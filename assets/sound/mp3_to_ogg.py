# -*- coding: utf-8 -*-
r"""
MP3 -> OGG 批量转换工具

调用 FFmpeg 将指定目录下的 MP3 文件批量转换为 OGG 格式 (Vorbis 编码)。
默认扫描当前工作目录（不递归），保留原文件，输出到同目录。

用法:
    python mp3_to_ogg.py                        # 转换当前目录所有 MP3
    python mp3_to_ogg.py -d D:\music -o D:\out  # 指定输入/输出目录
    python mp3_to_ogg.py -r                     # 递归处理子目录 (保留目录结构)
    python mp3_to_ogg.py -r --flatten           # 递归 + 扁平化输出到目标目录
    python mp3_to_ogg.py -q 8                   # 提高质量 (0-10)
    python mp3_to_ogg.py --delete-source        # 转换后删除原 MP3
    python mp3_to_ogg.py --overwrite            # 覆盖已存在的 OGG
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

if sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except (AttributeError, OSError):
        pass


def find_ffmpeg() -> str:
    """定位 ffmpeg 可执行文件；找不到时给出可读错误。"""
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    print("[错误] 未找到 ffmpeg。请确认已安装并加入 PATH。", file=sys.stderr)
    sys.exit(1)


def format_size(num_bytes: int) -> str:
    """字节数转人类可读字符串。"""
    size = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024.0:
            return f"{size:.2f} {unit}"
        size /= 1024.0
    return f"{size:.2f} TB"


def convert_one(
    ffmpeg: str,
    src: Path,
    dst: Path,
    quality: int,
    overwrite: bool,
) -> tuple[bool, str]:
    """转换单个文件；返回 (是否成功, 附加信息)。"""
    if dst.exists() and not overwrite:
        return False, "目标已存在 (使用 --overwrite 覆盖)"

    dst.parent.mkdir(parents=True, exist_ok=True)

    cmd = [
        ffmpeg,
        "-y" if overwrite else "-n",
        "-loglevel", "error",
        "-i", str(src),
        "-c:a", "libvorbis",
        "-q:a", str(quality),
        "-vn",
        str(dst),
    ]

    result = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )

    if result.returncode != 0:
        err = (result.stderr or "").strip().splitlines()
        msg = err[-1] if err else f"ffmpeg 退出码 {result.returncode}"
        return False, msg

    return True, ""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="使用 FFmpeg 将 MP3 批量转换为 OGG (Vorbis)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "-d", "--input-dir",
        type=Path,
        default=Path.cwd(),
        help="输入目录 (默认: 当前工作目录)",
    )
    parser.add_argument(
        "-o", "--output-dir",
        type=Path,
        default=None,
        help="输出目录 (默认: 与输入目录相同)",
    )
    parser.add_argument(
        "-q", "--quality",
        type=int,
        default=6,
        choices=range(0, 11),
        metavar="0-10",
        help="OGG 质量等级 0(最低)-10(最高)，默认 6",
    )
    parser.add_argument(
        "-r", "--recursive",
        action="store_true",
        help="递归扫描子目录中的 MP3",
    )
    parser.add_argument(
        "--flatten",
        action="store_true",
        help="扁平化输出 (所有 OGG 直接放在输出目录，同名自动加数字后缀)",
    )
    parser.add_argument(
        "--delete-source",
        action="store_true",
        help="转换成功后删除原 MP3 文件",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="覆盖已存在的 OGG 文件",
    )
    return parser.parse_args()


def find_mp3_files(input_dir: Path, recursive: bool) -> list[Path]:
    iterator = input_dir.rglob("*") if recursive else input_dir.iterdir()
    return sorted(
        p for p in iterator
        if p.is_file() and p.suffix.lower() == ".mp3"
    )


def compute_output_path(
    src: Path,
    input_dir: Path,
    output_dir: Path,
    flatten: bool,
    used: set[Path],
) -> Path:
    if flatten:
        stem = src.stem
        candidate = output_dir / f"{stem}.ogg"
        counter = 1
        while candidate in used or candidate.exists():
            candidate = output_dir / f"{stem}_{counter}.ogg"
            counter += 1
    else:
        rel = src.relative_to(input_dir)
        candidate = output_dir / rel.with_suffix(".ogg")

    used.add(candidate)
    return candidate


def main() -> int:
    args = parse_args()
    ffmpeg = find_ffmpeg()

    input_dir: Path = args.input_dir.resolve()
    output_dir: Path = (args.output_dir or input_dir).resolve()

    if not input_dir.is_dir():
        print(f"[错误] 输入目录不存在: {input_dir}", file=sys.stderr)
        return 1

    if args.flatten and not args.recursive:
        print("[提示] --flatten 通常与 -r 搭配使用；单层目录下 --flatten 无实际影响")

    mp3_files = find_mp3_files(input_dir, args.recursive)

    if not mp3_files:
        scope = "递归扫描" if args.recursive else "扫描"
        print(f"[提示] {scope} {input_dir} 中未找到 MP3 文件")
        return 0

    print("=" * 60)
    print(f"输入目录: {input_dir}")
    print(f"输出目录: {output_dir}")
    print(f"质量等级: {args.quality} (0-10)")
    print(f"递归模式: {'是' if args.recursive else '否'}")
    print(f"扁平化输出: {'是' if args.flatten else '否'}")
    print(f"覆盖模式: {'是' if args.overwrite else '否'}")
    print(f"删除原文件: {'是' if args.delete_source else '否'}")
    print(f"待转换文件数: {len(mp3_files)}")
    print("=" * 60)

    used_output_paths: set[Path] = set()

    success = 0
    skipped = 0
    failed = 0
    total_src = 0
    total_dst = 0
    start = time.time()

    for idx, src in enumerate(mp3_files, 1):
        dst = compute_output_path(
            src=src,
            input_dir=input_dir,
            output_dir=output_dir,
            flatten=args.flatten,
            used=used_output_paths,
        )
        rel = str(src.relative_to(input_dir))
        print(f"[{idx}/{len(mp3_files)}] {rel} ... ", end="", flush=True)

        ok, msg = convert_one(
            ffmpeg=ffmpeg,
            src=src,
            dst=dst,
            quality=args.quality,
            overwrite=args.overwrite,
        )

        if ok:
            src_size = src.stat().st_size
            dst_size = dst.stat().st_size
            total_src += src_size
            total_dst += dst_size
            success += 1
            ratio = (dst_size / src_size * 100) if src_size else 0
            print(f"OK  {format_size(src_size)} -> {format_size(dst_size)} ({ratio:.1f}%)")

            if args.delete_source:
                try:
                    src.unlink()
                    print(f"    已删除原文件: {rel}")
                except OSError as e:
                    print(f"    [警告] 删除原文件失败: {e}")
        else:
            if "目标已存在" in msg:
                skipped += 1
                print(f"跳过  ({msg})")
            else:
                failed += 1
                print(f"失败  {msg}")

    elapsed = time.time() - start
    print("=" * 60)
    print(f"完成: 成功 {success} / 跳过 {skipped} / 失败 {failed}")
    if success:
        print(f"总大小: {format_size(total_src)} -> {format_size(total_dst)}")
        if total_src:
            print(f"压缩比: {total_dst / total_src * 100:.1f}%")
    print(f"耗时: {elapsed:.2f} 秒")
    print("=" * 60)

    return 0 if failed == 0 else 2


if __name__ == "__main__":
    sys.exit(main())