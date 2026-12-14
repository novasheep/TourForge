from fastapi import APIRouter, UploadFile

router = APIRouter(prefix="/voice", tags=["voice"])


@router.post("/transcribe")
async def transcribe(file: UploadFile):
    return {
        "text": "",
        "provider": "xfyun-placeholder",
        "message": "讯飞 ASR 接口已预留；配置 XFYUN_APP_ID、XFYUN_API_KEY、XFYUN_API_SECRET 后接入。",
        "filename": file.filename,
    }


@router.post("/synthesize")
async def synthesize(payload: dict):
    return {
        "audio_url": "",
        "provider": "xfyun-placeholder",
        "message": "讯飞 TTS 接口已预留；当前返回文本用于前端降级朗读。",
        "text": payload.get("text", ""),
    }

