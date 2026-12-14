"""Export the photos and videos of the In 3D product pages (in-3d.html, san-pham-in-3d.html).

Sources: "source image and video/In 3D/Sản Phẩm/<n>. <product name>/", one folder per product, as the shop
prepared them for Shopee: retouched phone photos, square images with text, CapCut edits. A folder is
found by its number ("2." = the Christmas tree), so the long names can change.

Photos are used as they are: no crop, no colour change. Each one is turned upright (EXIF orientation) and
saved as WebP at 1080, 640 and 324 px wide (never wider than the source). The WebP files carry no EXIF,
so no camera or location data goes online. New products get a folder each in assets/img/in-3d/; the
extra stand and name plate photos sit next to the ones prepare-in-3d-media.py made.

Not used: "ghi chu.jpg" (a Shopee checkout screenshot), the stand CapCut edits (they open on a laptop
screen with a customer's name, the web keeps gia-do-dien-thoai.mp4), the clicker photos centred on the
pink manta hat (not one of the six hats on sale), the glowing ghost photos (lit from below by a phone
torch), the "Min VinFast" plate photos (a customer's plate with part of a phone number) and the raw
reindeer clips 2–7 (the time-lapse already shows the print).

Videos keep their colour and their sound (the clickers are about the "tách" sound): 720 px wide portrait
(1280 px wide landscape), H.264 + AAC, faststart, no metadata. Two are trimmed:
- cay-thong-bam: starts at 4.0 s, after the CapCut split-screen intro.
- tuan-loc: ends at 8.0 s, before the office desk with photo frames.

Requires Pillow, ffmpeg and ffprobe. Originals are never overwritten. Run from any directory:
    python scripts/prepare-in-3d-products-media.py [--images-only | --videos-only] [--force] [--manifest out.json]
--manifest writes the size of every exported photo and the length of every clip (for products.json).
"""
from pathlib import Path
import argparse
import json
import os
import shutil
import subprocess
import tempfile

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'source image and video' / 'In 3D' / 'Sản Phẩm'
IMAGES = ROOT / 'assets' / 'img' / 'in-3d'
VIDEOS = ROOT / 'assets' / 'video' / 'in-3d'

# Product folders by number: 1 stand, 2 tree, 3 ghost, 4 name plate, 5 reindeer, 6 bun, 7 pig, 8 clicker
# name (path under assets/img/in-3d, no extension): (folder number, file in it; * matches one file)
PHOTOS = {
    # 1. Phone stand: colours the first export did not have
    'gia-do-xanh-la-mo': (1, '10-gia-do-xanh-la-mo.jpg'),            # green stand open, "Tấn Dũng"
    'gia-do-xep-chong': (1, '11-gia-do-xep-chong-dien-thoai.jpg'),   # green stands stacked, phone on one
    'gia-do-cam-tay': (1, '12-gia-do-cam-tay.jpg'),                  # folded green stand between two fingers
    'gia-do-den-mo': (1, '13-gia-do-den-mo.jpg'),                    # black stand open
    'gia-do-do': (1, '1793455792664_*.jpg'),                         # red stand open, "CK Vương"
    'gia-do-hong': (1, '4b40d534-*.jpg'),                            # pink stand open, "VK Hiền"
    'gia-do-vang': (1, 'VANG.jpg'),                                  # yellow stand on the desk
    # 2. Christmas tree clicker. Colour names as in the shop's listing images
    'cay-thong/bo-suu-tap': (2, 'ảnh có text/f3714a43-*.png'),       # six trees, both kinds, with title
    'cay-thong/sau-mau': (2, '01-cay-thong-sau-mau.jpg'),
    'cay-thong/xep-hang': (2, '02-cay-thong-xep-hang.jpg'),
    'cay-thong/cam-tay': (2, '09-cay-thong-cam-tay.jpg'),
    'cay-thong/ngoi-sao': (2, 'ảnh có text/9f2e3128-*.png'),         # "Phiên bản ngôi sao"
    'cay-thong/moc-khoa': (2, 'ảnh có text/4c0230cf-*.png'),         # "Phiên bản móc khóa"
    'cay-thong/xanh-la-dam': (2, '03-cay-thong-xanh-la.jpg'),
    'cay-thong/xanh-la-da-quang': (2, '06-cay-thong-xanh-non.jpg'),
    'cay-thong/xanh-bac-ha': (2, '05-cay-thong-xanh-da-troi.jpg'),   # the listing calls the sky blue one "xanh bạc hà"
    'cay-thong/xanh-la-nhat': (2, '08-cay-thong-xanh-nhat-moc-khoa.jpg'),
    'cay-thong/xanh-phi-thuy': (2, '07-cay-thong-xanh-bac-ha-moc-khoa.jpg'),  # ... and the mint one "xanh phỉ thúy"
    'cay-thong/hong': (2, '04-cay-thong-hong.jpg'),
    # 3. Cute ghosts: one photo per model (the pink set), one group photo per colour
    'ma-cute/9-mau': (3, 'combo 6, full/28d93301-*.png'),
    'ma-cute/combo-6': (3, 'combo 6, full/ce48d646-*.png'),
    'ma-cute/hai-tac-va-quang-khan': (3, 'Hong/1793349813104_*.jpg'),
    'ma-cute/mot-sach': (3, 'Hong/1793291987197_*.jpg'),
    'ma-cute/game-thu': (3, 'Hong/1793291987264_*.jpg'),
    'ma-cute/nhiep-anh': (3, 'Hong/1793291987331_*.jpg'),
    'ma-cute/selfie': (3, 'Hong/1793291987297_*.jpg'),
    'ma-cute/mu-len': (3, 'Hong/1793291987233_*.jpg'),
    'ma-cute/dieu-da': (3, 'Hong/1793291987162_*.jpg'),
    'ma-cute/tinh-nghich': (3, 'Hong/1793291987128_*.jpg'),
    'ma-cute/hai-tac': (3, 'đen/1793634115306_*.jpg'),               # black pirate; also the "Đen" colour
    'ma-cute/quang-khan': (3, 'quang khan.jpg'),                     # three keychains in the hand
    'ma-cute/mau-trang': (3, 'trang/1793291033317_*.jpg'),
    'ma-cute/mau-hong': (3, 'Hong/1793291987096_*.jpg'),
    'ma-cute/mau-xanh-phi-thuy': (3, 'xanh phi thuy/1793291781425_*.jpg'),
    'ma-cute/mau-xanh-la-neon': (3, 'xanh lá neon/1793292608713_*.jpg'),
    'ma-cute/mau-xanh-duong': (3, 'xanh dương/1793293543164_*.jpg'),
    'ma-cute/mau-vang': (3, 'vang/1793293554224_*.jpg'),
    'ma-cute/mau-da': (3, 'da/1793293536244_*.jpg'),
    'ma-cute/mau-tim': (3, 'tim/1793293869207_*.jpg'),
    # 4. Name plate: more customer plates next to the two from the first export
    'bang-ten-bo-suu-tap': (4, 'Bảng tên mini 3D tùy chỉnh.png'),    # three plates, with title
    'bang-ten-2-tang-xanh-la': (4, '1792595475929_*.jpg'),           # green 2-line plate with phone number
    'bang-ten-den-icon': (4, '1792939149127_*.jpg'),                 # black plate, TikTok and Facebook icons
    'bang-ten-hong-1-tang': (4, '1792939148952_*.jpg'),              # pink one-line plate
    'bang-ten-hong-trai-tim': (4, '1795498521482_*.jpg'),            # pink plate with hearts
    'bang-ten-ba-bang': (4, '1795499030097_*.jpg'),                  # three plates stacked
    # 5. Reindeer
    'tuan-loc/bia': (5, '01_Anh_Bia_Tuan_Loc_Mui_Do.jpg'),
    'tuan-loc/can-canh': (5, '02_Can_Canh_Tuan_Loc_Mui_Do.jpg'),
    'tuan-loc/nho-xinh': (5, '03_Tuan_Loc_Nhin_Thuc_Te.jpg'),
    'tuan-loc/qua-noel': (5, '04_Goi_Y_Qua_Noel_Tuan_Loc.jpg'),
    'tuan-loc/tren-ban': (5, '1795880627011_*.jpg'),
    'tuan-loc/ca-dan': (5, '20261209_071314.jpg'),
    'tuan-loc/ca-dan-2': (5, '20261209_071351.jpg'),
    'tuan-loc/cam-tay': (5, '20261209_071420.jpg'),
    # 6. Steamed bun clicker
    'banh-bao/bia': (6, '01_Anh_Bia_Banh_Bao_Clicker.jpg'),
    'banh-bao/cach-bam': (6, '02_Cach_Bam_Clicker.jpg'),
    'banh-bao/can-canh': (6, '03_Can_Canh_Chi_Tiet_Banh_Bao.jpg'),
    'banh-bao/qua-tang': (6, '04_Goi_Y_Qua_Tang_Banh_Bao.jpg'),
    'banh-bao/hong': (6, '05_Banh_Bao_Clicker_Hong.jpg'),
    'banh-bao/vang': (6, '06_Banh_Bao_Clicker_Vang.jpg'),
    'banh-bao/xanh-ngoc': (6, '07_Banh_Bao_Clicker_Xanh_Ngoc.jpg'),
    'banh-bao/trang': (6, '08_Banh_Bao_Clicker_Trang.jpg'),
    'banh-bao/do': (6, '09_Banh_Bao_Clicker_Do.jpg'),
    # 7. Goggle-eyed pig
    'heo/bia': (7, '01_Anh_Bia_Heo_Mat_Loi.jpg'),
    'heo/qua-tang': (7, '02_Goi_Y_Qua_Tang_Heo_Mat_Loi.jpg'),
    'heo/thuc-te': (7, '03_Heo_Mat_Loi_Goc_Thuc_Te.jpg'),
    'heo/can-canh': (7, '04_Can_Canh_Heo_Mat_Loi.jpg'),
    'heo/xoay-mat': (7, '05_Cach_Xoay_Mat_Heo_Mat_Loi.jpg'),
    'heo/cam-tay': (7, 'Heo hồng mắt lòi 3D.png'),
    'heo/cam-tay-2': (7, 'Heo mắt lòi cực hài.png'),
    # 8. Clicker cute: one photo per hat
    'clicker/xuong-rong': (8, '1796202765316_*.jpg'),
    'clicker/dau-tay': (8, '1796202764946_*.jpg'),                   # with the "Nết Na" body
    'clicker/chum-nho': (8, '1796202764817_*.jpg'),                  # with the "Mắt Hí" body
    'clicker/hoa-hong': (8, '1796202765427_*.jpg'),
    'clicker/la-ngan-hanh': (8, '1796204968677_*.jpg'),
    'clicker/co-may-man': (8, '1796204868072_*.jpg'),
    'clicker/cam-tay': (8, '1796202764997_*.jpg'),
}

# name (assets/video/in-3d/<name>.mp4): folder, file, start, end (None = whole clip), poster second
CLIPS = {
    'cay-thong-bam': (2, 'video cay thong 1.mp4', 4.0, None, 1.0),
    'cay-thong-ca-nha': (2, 'video cay thong 2.mp4', 0, None, 1.1),
    'ma-cute': (3, 'video.mp4', 0, None, 8.5),
    'bang-ten-qua-trinh': (4, 'video_bang_ten.mp4', 0, None, 19.5),
    'tuan-loc': (5, 'video tuan loc 1.mp4', 0, 8.0, 0.9),
    'tuan-loc-time-lapse': (5, 'video tuan loc_time-lapse.mp4', 0, None, 10.5),
    'banh-bao': (6, 'video bánh bao.mp4', 0, None, 1.9),
    'banh-bao-bam': (6, 'video.mp4', 0, None, 0.8),
    'heo': (7, 'video_heo.mp4', 0, None, 1.1),
    'clicker-cute': (8, 'video clicker cute.mp4', 0, None, 3.6),
}
FADE = 0.25  # only where a clip is trimmed

SIZES = [('', 1080, 82), ('-640', 640, 80), ('-thumb', 324, 78)]


def folder(number):
    found = [p for p in SOURCE.iterdir() if p.is_dir() and p.name.startswith(f'{number}.')]
    if len(found) != 1:
        raise SystemExit(f'Expected one folder "{number}. …" in {SOURCE}, found {len(found)}.')
    return found[0]


def source_file(number, pattern):
    base = folder(number)
    found = sorted(base.glob(pattern)) if '*' in pattern else [base / pattern]
    if len(found) != 1 or not found[0].is_file():
        raise SystemExit(f'Expected one file {pattern!r} in {base.name}, found {len(found)}.')
    return found[0]


def open_photo(path):
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)
        if im.mode in ('RGBA', 'LA', 'P'):
            im = im.convert('RGBA')
            flat = Image.new('RGB', im.size, (255, 255, 255))
            flat.paste(im, mask=im.getchannel('A'))
            return flat
        return im.convert('RGB')


def save_webp(name, photo):
    for suffix, width, quality in SIZES:
        dest = IMAGES / f'{name}{suffix}.webp'
        dest.parent.mkdir(parents=True, exist_ok=True)
        width = min(width, photo.width)
        scaled = photo if width == photo.width else photo.resize(
            (width, round(photo.height * width / photo.width)), Image.Resampling.LANCZOS)
        scaled.save(dest, 'WEBP', quality=quality, method=6)  # no exif= : camera and location data stay offline
        print(f'  {dest.relative_to(ROOT).as_posix()}: {scaled.width}x{scaled.height}, {dest.stat().st_size:,} bytes')


def export_images(force, manifest):
    for name, (number, pattern) in PHOTOS.items():
        large = IMAGES / f'{name}.webp'
        if force or not all((IMAGES / f'{name}{suffix}.webp').exists() for suffix, _, _ in SIZES):
            path = source_file(number, pattern)
            photo = open_photo(path)
            print(f'{path.parent.name[:24]}…/{path.name[:40]}: {photo.width}x{photo.height}')
            save_webp(name, photo)
        with Image.open(large) as im:
            manifest['images'][name] = {'width': im.width, 'height': im.height}


def probe(ffprobe, path):
    return json.loads(subprocess.check_output([ffprobe, '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(path)]))


def render(ffmpeg, ffprobe, source, start, end, dest):
    meta = probe(ffprobe, source)
    has_audio = any(s['codec_type'] == 'audio' for s in meta['streams'])
    length = (end if end is not None else float(meta['format']['duration'])) - start
    vf = ["scale='if(gt(iw,ih),1280,720)':-2:flags=lanczos", 'format=yuv420p']
    af = []
    if start > 0:
        vf.append(f'fade=t=in:st=0:d={FADE}')
        af.append(f'afade=t=in:st=0:d={FADE}')
    if end is not None:
        vf.append(f'fade=t=out:st={length - FADE:.3f}:d={FADE}')
        af.append(f'afade=t=out:st={length - FADE:.3f}:d={FADE}')

    command = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y']
    if start > 0:
        command += ['-ss', str(start)]
    command += ['-i', str(source), '-t', f'{length:.3f}', '-map', '0:v:0', '-vf', ','.join(vf),
                '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-maxrate', '1800k', '-bufsize', '3600k',
                '-profile:v', 'high', '-level:v', '3.1']
    if has_audio:
        command += ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '96k']
        if af:
            command += ['-af', ','.join(af)]
    command += ['-movflags', '+faststart', '-map_metadata', '-1', '-map_chapters', '-1']

    # Replace a published clip only after the complete render succeeds
    handle, temp_name = tempfile.mkstemp(prefix=f'{dest.stem}-render-', suffix='.mp4', dir=VIDEOS)
    os.close(handle)
    temporary = Path(temp_name)
    try:
        subprocess.run(command + [str(temporary)], check=True)
        temporary.replace(dest)
    finally:
        temporary.unlink(missing_ok=True)


def export_videos(ffmpeg, ffprobe, force, manifest):
    VIDEOS.mkdir(parents=True, exist_ok=True)
    for name, (number, file, start, end, poster_at) in CLIPS.items():
        dest = VIDEOS / f'{name}.mp4'
        if force or not dest.exists():
            render(ffmpeg, ffprobe, source_file(number, file), start, end, dest)
        poster = VIDEOS / f'{name}-poster.webp'
        if force or not poster.exists():
            subprocess.run([
                ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
                '-ss', str(poster_at), '-i', str(dest), '-frames:v', '1',
                '-vf', 'scale=720:720:force_original_aspect_ratio=decrease',
                '-c:v', 'libwebp', '-quality', '82', str(poster),
            ], check=True)
        meta = probe(ffprobe, dest)
        v = next(s for s in meta['streams'] if s['codec_type'] == 'video')
        audio = any(s['codec_type'] == 'audio' for s in meta['streams'])
        seconds = float(meta['format']['duration'])
        manifest['videos'][name] = {'width': v['width'], 'height': v['height'], 'seconds': round(seconds, 2), 'audio': audio}
        print(f'{dest.relative_to(ROOT).as_posix()}: {seconds:.2f}s, {v["width"]}x{v["height"]}, '
              f'{"with" if audio else "no"} audio, {dest.stat().st_size:,} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--images-only', action='store_true')
    parser.add_argument('--videos-only', action='store_true')
    parser.add_argument('--force', action='store_true', help='Replace derived outputs only; never source media.')
    parser.add_argument('--manifest', type=Path, help='Write photo sizes and clip lengths to this JSON file.')
    args = parser.parse_args()
    ffmpeg = shutil.which('ffmpeg')
    ffprobe = shutil.which('ffprobe')
    if not args.images_only and (not ffmpeg or not ffprobe):
        raise SystemExit('ffmpeg and ffprobe must be on PATH.')
    manifest = {'images': {}, 'videos': {}}
    if not args.videos_only:
        export_images(args.force, manifest)
    if not args.images_only:
        export_videos(ffmpeg, ffprobe, args.force, manifest)
    if args.manifest:
        args.manifest.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding='utf-8')
        print(f'Manifest: {args.manifest}')
