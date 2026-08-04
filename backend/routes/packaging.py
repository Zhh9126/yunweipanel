import os
import zipfile
import fnmatch
from fastapi import APIRouter, HTTPException, Query, File, UploadFile
from pydantic import BaseModel
from typing import List, Optional
import yaml

with open(os.path.join(os.path.dirname(__file__), "..", "..", "config.yaml"), "r", encoding="utf-8") as f:
    config = yaml.safe_load(f)

WORKSPACE_DIR = config["storage"]["workspace_dir"]
PACKAGES_DIR = config["storage"]["packages_dir"]

router = APIRouter(prefix="/api/package", tags=["packaging"])

# ===== 各语言/通用的排除规则 =====
UNIVERSAL_EXCLUDES = [
    ".git", ".gitignore", ".gitattributes",
    ".svn", ".hg",
    ".idea", ".vscode", ".vs",
    ".DS_Store", "Thumbs.db", "desktop.ini",
    "*.log", "*.tmp", "*.swp", "*.swo",
    ".env", ".env.*",
    "*.bak", "*.orig",
    "docker-compose.override.yml",
]

LANGUAGE_EXCLUDES = {
    "Python": [
        "__pycache__", "*.pyc", "*.pyo", "*.pyd",
        ".pytest_cache", ".mypy_cache", ".tox",
        "venv", ".venv", "env",
        "*.egg-info", "dist", "build",
        ".eggs", "htmlcov", ".coverage",
        "tests", "test", "test_*",
    ],
    "Node.js": [
        "node_modules",
        "dist", "build", ".next", ".nuxt", ".output",
        "coverage", ".nyc_output",
        "__tests__", "test", "tests", "spec",
        ".cache", ".parcel-cache",
        "*.test.js", "*.spec.js", "*.test.ts", "*.spec.ts",
        "jest.config.*", "vitest.config.*",
        ".eslintcache",
    ],
    "Rust": [
        "target",
        "*.rlib",
        "tests",
    ],
    "Go": [
        "vendor",
        "*_test.go",
        "testdata",
    ],
    "Java": [
        "target", "build", ".gradle", "gradle",
        "*.class", "*.jar", "*.war",
        "out",
        "src/test",
        ".settings", ".classpath", ".project",
    ],
    "C/C++": [
        "build", "cmake-build-*",
        "*.o", "*.obj", "*.so", "*.dll", "*.exe", "*.a", "*.lib",
        "CMakeFiles", "CMakeCache.txt",
    ],
    "PHP": [
        "vendor",
        "tests", "test",
        ".phpunit.cache",
        "storage/logs",
    ],
}


def detect_language(project_path):
    """检测项目语言类型"""
    files = os.listdir(project_path) if os.path.isdir(project_path) else []
    if "Cargo.toml" in files:
        return "Rust"
    if "go.mod" in files:
        return "Go"
    if "pom.xml" in files or "build.gradle" in files:
        return "Java"
    if "package.json" in files:
        return "Node.js"
    if "requirements.txt" in files or "setup.py" in files or "pyproject.toml" in files:
        return "Python"
    if any(f.endswith(".py") for f in files):
        return "Python"
    if "composer.json" in files:
        return "PHP"
    if "CMakeLists.txt" in files or "Makefile" in files:
        return "C/C++"
    return "未知"


def parse_gitignore(project_path):
    """读取 .gitignore 中的模式"""
    gitignore_path = os.path.join(project_path, ".gitignore")
    patterns = []
    if os.path.exists(gitignore_path):
        with open(gitignore_path, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#"):
                    patterns.append(line.rstrip("/"))
    return patterns


def should_exclude(rel_path, exclude_patterns):
    """判断路径是否应该被排除"""
    parts = rel_path.replace("\\", "/").split("/")
    for part in parts:
        for pattern in exclude_patterns:
            if fnmatch.fnmatch(part, pattern):
                return True
            if fnmatch.fnmatch(part.lower(), pattern.lower()):
                return True
    # 也匹配完整的相对路径
    for pattern in exclude_patterns:
        if fnmatch.fnmatch(rel_path.replace("\\", "/"), pattern):
            return True
    return False


def scan_project_files(project_path, language):
    """扫描项目，返回要打包的文件列表和被排除的列表"""
    exclude_patterns = list(UNIVERSAL_EXCLUDES)
    lang_excludes = LANGUAGE_EXCLUDES.get(language, [])
    exclude_patterns.extend(lang_excludes)

    # 加入 .gitignore 的规则
    gitignore_patterns = parse_gitignore(project_path)
    exclude_patterns.extend(gitignore_patterns)

    included = []
    excluded = []
    total_size = 0
    excluded_size = 0

    for root, dirs, files in os.walk(project_path):
        # 过滤掉被排除的目录（原地修改 dirs 可以阻止 os.walk 继续深入）
        filtered_dirs = []
        for d in dirs:
            rel = os.path.relpath(os.path.join(root, d), project_path)
            if should_exclude(rel, exclude_patterns):
                # 计算被排除目录的大小
                dir_path = os.path.join(root, d)
                try:
                    dir_size = sum(
                        os.path.getsize(os.path.join(dp, fn))
                        for dp, _, fns in os.walk(dir_path) for fn in fns
                    )
                except:
                    dir_size = 0
                excluded.append({"path": rel, "type": "dir", "size": dir_size})
                excluded_size += dir_size
            else:
                filtered_dirs.append(d)
        dirs[:] = filtered_dirs

        for f in files:
            file_path = os.path.join(root, f)
            rel = os.path.relpath(file_path, project_path)
            try:
                fsize = os.path.getsize(file_path)
            except:
                fsize = 0

            if should_exclude(rel, exclude_patterns):
                excluded.append({"path": rel, "type": "file", "size": fsize})
                excluded_size += fsize
            else:
                included.append({"path": rel, "size": fsize})
                total_size += fsize

    return included, excluded, total_size, excluded_size


@router.get("/workspace")
def list_workspace_projects():
    """列出工作空间下的所有项目"""
    if not os.path.isdir(WORKSPACE_DIR):
        raise HTTPException(status_code=500, detail=f"工作空间路径不存在: {WORKSPACE_DIR}")

    projects = []
    for item in sorted(os.listdir(WORKSPACE_DIR)):
        path = os.path.join(WORKSPACE_DIR, item)
        if os.path.isdir(path) and not item.startswith("."):
            language = detect_language(path)
            projects.append({
                "name": item,
                "path": path,
                "language": language,
            })
    return projects


class PreviewResponse(BaseModel):
    project_name: str
    language: str
    included_count: int
    excluded_count: int
    included_size: int
    excluded_size: int
    excluded_top: list  # 被排除的最大项
    rules_applied: list


@router.get("/preview")
def preview_package(project_name: str = Query(...)):
    """预览打包内容：展示哪些文件会被包含，哪些会被排除"""
    project_path = os.path.join(WORKSPACE_DIR, project_name)
    if not os.path.isdir(project_path):
        raise HTTPException(status_code=404, detail=f"项目不存在: {project_name}")

    language = detect_language(project_path)
    included, excluded, inc_size, exc_size = scan_project_files(project_path, language)

    # 取排除的最大项 top 10
    excluded_sorted = sorted(excluded, key=lambda x: x["size"], reverse=True)[:15]

    # 获取应用的规则
    rules = list(UNIVERSAL_EXCLUDES)
    rules.extend(LANGUAGE_EXCLUDES.get(language, []))
    gitignore = parse_gitignore(project_path)
    if gitignore:
        rules.extend([f"(来自.gitignore) {p}" for p in gitignore[:10]])

    return {
        "project_name": project_name,
        "language": language,
        "included_count": len(included),
        "excluded_count": len(excluded),
        "included_size": inc_size,
        "excluded_size": exc_size,
        "excluded_top": excluded_sorted,
        "rules_applied": rules,
    }


@router.post("/create")
def create_package(project_name: str = Query(...), custom_excludes: Optional[str] = Query(None)):
    """创建干净的部署包 (.zip)"""
    project_path = os.path.join(WORKSPACE_DIR, project_name)
    if not os.path.isdir(project_path):
        raise HTTPException(status_code=404, detail=f"项目不存在: {project_name}")

    language = detect_language(project_path)
    included, excluded, inc_size, exc_size = scan_project_files(project_path, language)

    # 额外排除（用户可自定义）
    extra_excludes = []
    if custom_excludes:
        extra_excludes = [e.strip() for e in custom_excludes.split(",") if e.strip()]

    # 创建打包输出目录
    output_dir = os.path.join(PACKAGES_DIR, project_name)
    os.makedirs(output_dir, exist_ok=True)
    zip_filename = f"{project_name}_deploy.zip"
    zip_path = os.path.join(output_dir, zip_filename)

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for item in included:
            file_path = os.path.join(project_path, item["path"])
            if extra_excludes and should_exclude(item["path"], extra_excludes):
                continue
            arcname = os.path.join(project_name, item["path"])
            try:
                zf.write(file_path, arcname)
            except (PermissionError, OSError):
                pass  # 跳过无法读取的文件

    final_size = os.path.getsize(zip_path)

    return {
        "message": f"打包完成！共打包 {len(included)} 个文件",
        "zip_path": zip_path,
        "zip_filename": zip_filename,
        "zip_size": final_size,
        "included_count": len(included),
        "excluded_count": len(excluded),
        "original_size": inc_size,
        "download_url": f"/api/package/download?path={zip_path.replace(os.sep, '/')}",
    }


@router.get("/download")
def download_package(path: str = Query(...)):
    """下载生成的部署包（仅允许 packages 目录内文件）"""
    from fastapi.responses import FileResponse
    abs_path = os.path.abspath(path)
    packages_root = os.path.abspath(PACKAGES_DIR)
    if not abs_path.startswith(packages_root + os.sep) and abs_path != packages_root:
        raise HTTPException(status_code=403, detail="禁止访问 packages 目录以外的文件")
    if not os.path.exists(abs_path):
        raise HTTPException(status_code=404, detail="文件不存在")
    return FileResponse(abs_path, filename=os.path.basename(abs_path), media_type="application/zip")

@router.post("/upload")
async def upload_package(file: UploadFile = File(...)):
    """接收客户端上传的压缩包"""
    output_dir = os.path.join(PACKAGES_DIR, "uploads")
    os.makedirs(output_dir, exist_ok=True)
    zip_path = os.path.join(output_dir, file.filename)
    
    try:
        with open(zip_path, "wb") as f:
            content = await file.read()
            f.write(content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"上传失败: {str(e)}")
        
    return {
        "message": "上传成功",
        "zip_path": zip_path,
        "filename": file.filename,
        "size": len(content)
    }


