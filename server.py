import asyncio
import json
import logging
import os
import tempfile
import uuid
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated, List, Optional

import bcrypt
import jwt
from bson import ObjectId
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, File, Header, HTTPException, UploadFile
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, BeforeValidator, ConfigDict, EmailStr, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

from emergentintegrations.llm.chat import ImageContent, LlmChat, StreamDone, TextDelta, UserMessage
from emergentintegrations.llm.openai import OpenAISpeechToText

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
JWT_SECRET = os.environ["JWT_SECRET"]
LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
JWT_DAYS = 30
logger = logging.getLogger(__name__)

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("email", ASCENDING)], name="email", unique=True)],
    "checkins": [IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created")],
    "settings": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s): %s", collection, exc)


# ---------- Models ----------
PyObjectId = Annotated[str, BeforeValidator(lambda v: str(v) if isinstance(v, ObjectId) else v)]


class BaseDocument(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    id: Optional[PyObjectId] = Field(default=None, alias="_id")

    @classmethod
    def from_mongo(cls, doc: dict):
        return cls.model_validate(doc)

    def to_mongo(self) -> dict:
        data = self.model_dump(by_alias=True, exclude={"id"})
        data.pop("_id", None)
        return data


class User(BaseDocument):
    email: str
    name: str
    password_hash: str
    created_at: str


class Solution(BaseModel):
    title: str
    detail: str


class CheckIn(BaseDocument):
    user_id: str
    kind: str  # face | quiz | voice
    mood: str
    intensity: int
    summary: str
    solutions: List[Solution]
    affirmation: str
    input_text: str = ""
    created_at: str


class Settings(BaseDocument):
    user_id: str
    reminders_enabled: bool = False
    reminder_hour: int = 20
    background_analysis: bool = False
    auto_scan_interval: int = 60


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class FaceIn(BaseModel):
    image_base64: str


class QuizAnswer(BaseModel):
    question: str
    answer: str


class QuizIn(BaseModel):
    answers: List[QuizAnswer]
    note: str = ""


class SettingsIn(BaseModel):
    reminders_enabled: Optional[bool] = None
    reminder_hour: Optional[int] = Field(default=None, ge=0, le=23)
    background_analysis: Optional[bool] = None
    auto_scan_interval: Optional[int] = Field(default=None, ge=30, le=600)


def public_user(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name}


def checkin_out(c: CheckIn) -> dict:
    return c.model_dump()


# ---------- Auth ----------
def make_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": user_id, "iat": now, "exp": now + timedelta(days=JWT_DAYS)}, JWT_SECRET, algorithm="HS256")


async def current_user(authorization: str = Header(default="")) -> User:
    err = HTTPException(401, "Invalid or expired session")
    if not authorization.startswith("Bearer "):
        raise err
    try:
        payload = jwt.decode(authorization[7:], JWT_SECRET, algorithms=["HS256"])
        oid = ObjectId(payload["sub"])
    except Exception:
        raise err
    doc = await db.users.find_one({"_id": oid})
    if not doc:
        raise err
    return User.from_mongo(doc)


app = FastAPI()


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


api = APIRouter(prefix="/api")


@api.post("/auth/register")
async def register(data: RegisterIn):
    email = data.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Email already registered")
    user = User(
        email=email,
        name=data.name.strip(),
        password_hash=bcrypt.hashpw(data.password.encode(), bcrypt.gensalt()).decode(),
        created_at=datetime.now(timezone.utc).isoformat(),
    )
    res = await db.users.insert_one(user.to_mongo())
    user.id = str(res.inserted_id)
    return {"token": make_token(user.id), "user": public_user(user)}


@api.post("/auth/login")
async def login(data: LoginIn):
    doc = await db.users.find_one({"email": data.email.lower()})
    if not doc or not bcrypt.checkpw(data.password.encode(), doc["password_hash"].encode()):
        raise HTTPException(401, "Incorrect email or password")
    user = User.from_mongo(doc)
    return {"token": make_token(user.id), "user": public_user(user)}


@api.get("/auth/me")
async def me(user: User = Depends(current_user)):
    return public_user(user)


# ---------- AI analysis ----------
SYSTEM = (
    "You are MindMend, a warm, supportive wellbeing companion (not a doctor). "
    "You analyse a person's emotional state from the provided signal and give practical, kind solutions. "
    "Respond ONLY with compact JSON, no markdown, matching exactly: "
    '{"mood": "one or two words e.g. Calm, Stressed, Sad, Anxious, Happy, Tired, Neutral", '
    '"intensity": integer 1-10, "summary": "2-3 sentence empathetic reflection addressed to the user", '
    '"solutions": [{"title": "short action", "detail": "1-2 sentence how-to"}] (exactly 3 items), '
    '"affirmation": "one short encouraging sentence"}. '
    "If signs of crisis or self-harm appear, include a solution urging them to contact local emergency services or a crisis helpline."
)


async def run_analysis(user_id: str, prompt: str, image_b64: Optional[str] = None) -> dict:
    chat = LlmChat(api_key=LLM_KEY, session_id=f"analysis-{uuid.uuid4()}", system_message=SYSTEM).with_model("openai", "gpt-5.4")
    msg = UserMessage(text=prompt, file_contents=[ImageContent(image_base64=image_b64)] if image_b64 else None)
    out = ""
    try:
        async for ev in chat.stream_message(msg):
            if isinstance(ev, TextDelta):
                out += ev.content
            elif isinstance(ev, StreamDone):
                break
        data = json.loads(out[out.find("{"): out.rfind("}") + 1])
        sols = [Solution(title=str(s.get("title", "")), detail=str(s.get("detail", ""))) for s in data.get("solutions", [])][:3]
        return {
            "mood": str(data.get("mood", "Neutral"))[:30],
            "intensity": max(1, min(10, int(data.get("intensity", 5)))),
            "summary": str(data.get("summary", "")),
            "solutions": sols,
            "affirmation": str(data.get("affirmation", "")),
        }
    except Exception as exc:
        logger.exception("analysis failed: %s | raw=%s", exc, out[:300])
        raise HTTPException(502, "AI analysis failed, please try again")


async def save_checkin(user_id: str, kind: str, result: dict, input_text: str = "") -> dict:
    c = CheckIn(user_id=user_id, kind=kind, input_text=input_text, created_at=datetime.now(timezone.utc).isoformat(), **result)
    res = await db.checkins.insert_one(c.to_mongo())
    c.id = str(res.inserted_id)
    return checkin_out(c)


@api.post("/analyze/face")
async def analyze_face(data: FaceIn, user: User = Depends(current_user)):
    b64 = data.image_base64.split(",", 1)[-1]
    if len(b64) < 1000:
        raise HTTPException(400, "Image is missing or too small")
    result = await run_analysis(
        user.id,
        f"This is a selfie of {user.name}. Read their facial expression, eyes, posture and visible cues to infer their current emotional state, then give solutions. "
        "If no face is visible, set mood to 'Unclear', intensity 1, and ask them to retake the photo in the summary.",
        b64,
    )
    return await save_checkin(user.id, "face", result)


@api.post("/analyze/questionnaire")
async def analyze_quiz(data: QuizIn, user: User = Depends(current_user)):
    if not data.answers:
        raise HTTPException(400, "Answers required")
    text = "\n".join(f"Q: {a.question}\nA: {a.answer}" for a in data.answers)
    if data.note.strip():
        text += f"\nIn their own words: {data.note.strip()}"
    result = await run_analysis(user.id, f"{user.name} answered a mood check-in questionnaire:\n{text}")
    return await save_checkin(user.id, "quiz", result, text)


@api.post("/analyze/voice")
async def analyze_voice(audio: UploadFile = File(...), user: User = Depends(current_user)):
    content = await audio.read()
    if len(content) < 2000:
        raise HTTPException(400, "Recording too short, please speak a little longer")
    ext = Path(audio.filename or "rec.m4a").suffix or ".m4a"
    if "webm" in (audio.content_type or ""):
        ext = ".webm"
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
        tmp.write(content)
        path = tmp.name
    try:
        stt = OpenAISpeechToText(api_key=LLM_KEY)
        with open(path, "rb") as f:
            resp = await stt.transcribe(file=f, model="gpt-4o-mini-transcribe", response_format="json")
        transcript = (resp.text or "").strip()
    except Exception as exc:
        logger.exception("transcription failed: %s", exc)
        raise HTTPException(502, "Could not transcribe audio, please try again")
    finally:
        with suppress(Exception):
            os.remove(path)
    if not transcript:
        raise HTTPException(422, "We couldn't catch that. Please try again and speak clearly.")
    result = await run_analysis(
        user.id,
        f"{user.name} recorded a voice check-in. Transcript: \"{transcript}\". Analyse their words, tone cues and themes to infer emotional state.",
    )
    return await save_checkin(user.id, "voice", result, transcript)


# ---------- Check-ins ----------
@api.get("/checkins")
async def list_checkins(user: User = Depends(current_user)):
    docs = await db.checkins.find({"user_id": user.id}).sort("created_at", -1).to_list(200)
    return [checkin_out(CheckIn.from_mongo(d)) for d in docs]


def oid(s: str) -> ObjectId:
    if not ObjectId.is_valid(s):
        raise HTTPException(404, "Not found")
    return ObjectId(s)


@api.get("/checkins/{cid}")
async def get_checkin(cid: str, user: User = Depends(current_user)):
    d = await db.checkins.find_one({"_id": oid(cid), "user_id": user.id})
    if not d:
        raise HTTPException(404, "Not found")
    return checkin_out(CheckIn.from_mongo(d))


@api.delete("/checkins/{cid}")
async def delete_checkin(cid: str, user: User = Depends(current_user)):
    r = await db.checkins.delete_one({"_id": oid(cid), "user_id": user.id})
    if not r.deleted_count:
        raise HTTPException(404, "Not found")
    return {"ok": True}


# ---------- Settings ----------
async def load_settings(user_id: str) -> Settings:
    d = await db.settings.find_one({"user_id": user_id})
    return Settings.from_mongo(d) if d else Settings(user_id=user_id)


@api.get("/settings")
async def get_settings(user: User = Depends(current_user)):
    return (await load_settings(user.id)).model_dump(exclude={"id"})


@api.put("/settings")
async def put_settings(data: SettingsIn, user: User = Depends(current_user)):
    s = await load_settings(user.id)
    updated = s.model_copy(update=data.model_dump(exclude_none=True))
    await db.settings.update_one({"user_id": user.id}, {"$set": updated.to_mongo()}, upsert=True)
    return updated.model_dump(exclude={"id"})


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=False, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")


@app.on_event("startup")
async def start_index_build():
    app.state.index_task = asyncio.create_task(ensure_indexes())


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
