from fastapi import APIRouter, File, UploadFile, Depends, HTTPException, Request, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import Optional
import os
import re
import uuid
import json
import asyncio

from ..database import get_db
from ..models import CustomScript
from ..utils.executor import LocalExecutor, get_executor

router = APIRouter(prefix="/api/scripts", tags=["Custom Scripts"])

def parse_shell_read_prompts(content: str):
    params = []
    lines = content.splitlines()
    pattern = re.compile(r'^\s*read\s+-p\s+([\'"])(.*?)\1\s+([A-Za-z0-9_]+)')
    pattern_no_quotes = re.compile(r'^\s*read\s+-p\s+([^\s\'"]+)\s+([A-Za-z0-9_]+)')
    
    for line in lines:
        if line.strip().startswith('#'):
            continue
        m = pattern.search(line)
        if m:
            prompt_text = m.group(2)
            var_name = m.group(3)
            params.append({"var": var_name, "prompt": prompt_text.strip()})
            continue
        m_nq = pattern_no_quotes.search(line)
        if m_nq:
            prompt_text = m_nq.group(1)
            var_name = m_nq.group(2)
            params.append({"var": var_name, "prompt": prompt_text.strip()})
            
    return params

@router.post("/upload")
async def upload_script(file: UploadFile = File(...), db: Session = Depends(get_db)):
    content = (await file.read()).decode('utf-8', errors='ignore')
    parsed_params = parse_shell_read_prompts(content)
    db_script = db.query(CustomScript).filter(CustomScript.name == file.filename).first()
    if db_script:
        db_script.content = content
        db_script.parsed_params = parsed_params
    else:
        db_script = CustomScript(name=file.filename, content=content, parsed_params=parsed_params)
        db.add(db_script)
    db.commit()
    db.refresh(db_script)
    return {"id": db_script.id, "name": db_script.name, "parsed_params": db_script.parsed_params}

@router.get("")
def list_scripts(db: Session = Depends(get_db)):
    scripts = db.query(CustomScript).order_by(CustomScript.id.desc()).all()
    return scripts

@router.delete("/{script_id}")
def delete_script(script_id: int, db: Session = Depends(get_db)):
    db_script = db.query(CustomScript).filter(CustomScript.id == script_id).first()
    if not db_script:
        raise HTTPException(status_code=404, detail="Script not found")
    db.delete(db_script)
    db.commit()
    return {"status": "ok"}

async def execute_script_stream(script: CustomScript, request: Request, param_values: dict, server_id: int = None, db: Session = None):
    executor = get_executor(server_id, db) if server_id else LocalExecutor()

    if server_id:
        remote_path = f"/tmp/{uuid.uuid4().hex}_{script.name}"
        executor.write_file(remote_path, script.content)
        executor.chmod(remote_path, 0o755)

        stdin_content = ""
        for p in script.parsed_params:
            val = param_values.get(p["var"], "")
            stdin_content += f"{val}\n"

        stdin_redirect = f"echo '{stdin_content.strip()}' | " if stdin_content.strip() else ""
        r = executor.exec_sync(f"{stdin_redirect}bash {remote_path}", timeout=120)

        if r["stdout"]:
            for line in r["stdout"].splitlines():
                yield f"data: {json.dumps({'log': line})}\n\n"
        if r["stderr"]:
            for line in r["stderr"].splitlines():
                yield f"data: {json.dumps({'log': f'[STDERR] {line}'})}\n\n"
        yield f"data: {json.dumps({'done': True, 'code': r['exit_code']})}\n\n"
        executor.remove(remote_path)
    else:
        script_path = f"/tmp/{uuid.uuid4().hex}_{script.name}"
        with open(script_path, "w", encoding="utf-8") as f:
            f.write(script.content)
        os.chmod(script_path, 0o755)

        stdin_content = ""
        for p in script.parsed_params:
            val = param_values.get(p["var"], "")
            stdin_content += f"{val}\n"

        cmd = ["bash", script_path]
        process = await asyncio.create_subprocess_exec(
            *cmd, stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
        )
        if stdin_content:
            process.stdin.write(stdin_content.encode('utf-8'))
            await process.stdin.drain()
        process.stdin.close()

        try:
            while True:
                if await request.is_disconnected():
                    try:
                        process.terminate()
                    except Exception:
                        pass
                    break
                line = await process.stdout.readline()
                if not line:
                    break
                text = line.decode('utf-8', errors='replace').strip('\n\r')
                yield f"data: {json.dumps({'log': text})}\n\n"
            await process.wait()
            yield f"data: {json.dumps({'done': True, 'code': process.returncode})}\n\n"
        finally:
            if os.path.exists(script_path):
                os.remove(script_path)

@router.post("/{script_id}/execute")
async def execute_script(script_id: int, request: Request, server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    db_script = db.query(CustomScript).filter(CustomScript.id == script_id).first()
    if not db_script:
        raise HTTPException(status_code=404, detail="Script not found")
    try:
        body = await request.json()
        param_values = body.get("params", {})
    except Exception:
        param_values = {}
    return StreamingResponse(execute_script_stream(db_script, request, param_values, server_id, db), media_type="text/event-stream")
