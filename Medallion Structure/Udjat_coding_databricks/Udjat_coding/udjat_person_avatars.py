# Databricks notebook source
# MAGIC %md
# MAGIC # 🗣️ Person avatars (NEW): photos to animate
# MAGIC For every person in `gold.person`, this notebook downloads **several candidate photos** from their
# MAGIC Wikipedia article (not only the main one), so your team can pick the best **front-facing face** to animate.
# MAGIC
# MAGIC - Files go to the volume `udjat.gold.person_avatars/<person_key>/<n>.jpg`
# MAGIC - Every candidate is a row in `udjat.gold.person_avatar_candidate`
# MAGIC - Each photo gets an automatic **face check**. The best photo with one clear front-facing face is chosen automatically.
# MAGIC - Final result per person in `udjat.gold.person_media`:
# MAGIC   - **animate**: a good face was found → this person talks
# MAGIC   - **photo_only**: there is a photo, but not good enough to animate → show the photo
# MAGIC   - **no_photo**: nothing found → the website shows "photo not found"
# MAGIC - Your team can always change the choice (see the last cells).
# MAGIC
# MAGIC Run it after `udjat_workflow`. People who already have candidates are skipped, so new people are quick.

# COMMAND ----------

# MAGIC %pip install "opencv-python-headless==4.10.0.84" --quiet

# COMMAND ----------

dbutils.library.restartPython()

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE VOLUME IF NOT EXISTS udjat.gold.person_avatars;
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.gold.person_avatar_candidate (
# MAGIC   person_id          BIGINT,
# MAGIC   person_key         STRING,
# MAGIC   person_name        STRING,
# MAGIC   candidate_no       INT,       -- 1 = the article's main picture
# MAGIC   file_path          STRING,    -- the downloaded file in the volume
# MAGIC   image_url          STRING,    -- where it came from
# MAGIC   photo_page         STRING,    -- Wikimedia Commons page (credit + licence details)
# MAGIC   width              INT,
# MAGIC   height             INT,
# MAGIC   description        STRING,
# MAGIC   photo_credit       STRING,
# MAGIC   photo_license      STRING,
# MAGIC   looks_like_remains BOOLEAN,   -- mummy / skull / remains: never animated
# MAGIC   face_found         BOOLEAN,   -- a front-facing face was detected
# MAGIC   faces              INT,       -- how many faces
# MAGIC   face_size          DOUBLE,    -- face width / picture's short side (0.15 = 15%)
# MAGIC   eyes_found         INT,
# MAGIC   good_for_animation BOOLEAN,   -- one clear face, big enough, not remains (NULL = couldn't check)
# MAGIC   chosen             BOOLEAN,   -- the photo used to animate this person (set automatically, your team can change it)
# MAGIC   downloaded_at      TIMESTAMP,
# MAGIC   rules_version      INT,       -- which version of the photo rules made this row (older rows are redone automatically)
# MAGIC   face_x DOUBLE, face_y DOUBLE, face_w DOUBLE, face_h DOUBLE   -- where the face is (0-1 of the picture), so the website can move the mouth
# MAGIC );

# COMMAND ----------

# tables made before the face check get its columns (no data is changed)
NEW_COLS = {"face_found": "BOOLEAN", "faces": "INT", "face_size": "DOUBLE", "eyes_found": "INT", "good_for_animation": "BOOLEAN",
            "rules_version": "INT", "face_x": "DOUBLE", "face_y": "DOUBLE", "face_w": "DOUBLE", "face_h": "DOUBLE"}
have = spark.table("udjat.gold.person_avatar_candidate").columns
missing = [f"{c} {t}" for c, t in NEW_COLS.items() if c not in have]
if missing:
    spark.sql(f"ALTER TABLE udjat.gold.person_avatar_candidate ADD COLUMNS ({', '.join(missing)})")

# COMMAND ----------

import json, os, re, time, urllib.parse, requests
from pyspark.sql import functions as F

dbutils.widgets.text("max_candidates", "6", "Photos per person")
dbutils.widgets.dropdown("redo", "no", ["no", "yes"], "Download again for people who already have photos")
MAX_CANDIDATES = int(dbutils.widgets.get("max_candidates"))
REDO = dbutils.widgets.get("redo") == "yes"
RULES_VERSION = 3   # raise this number when the photo rules change: everyone is processed again automatically
VOLUME = "/Volumes/udjat/gold/person_avatars"
WIDTH = 1024                                   # downloaded size (long side), plenty for animation tools
HEADERS = {"User-Agent": "UdjatMuseumProject/1.0 (https://github.com/HassanG04/depi_museum; student project)"}

def get(url, **kw):
    """requests.get that waits and tries again when Wikipedia says 'too many requests' (429) or is busy."""
    for attempt in range(5):
        r = requests.get(url, headers=HEADERS, **kw)
        if r.status_code not in (429, 503):
            return r
        wait = int(r.headers.get("Retry-After", "0") or 0) or 5 * (attempt + 1)
        print(f"   (Wikipedia asked to slow down, waiting {wait}s)")
        time.sleep(wait)
    return r
SKIP_WORDS = re.compile(r"map|logo|icon|flag|plan|chart|diagram|signature|coat_of_arms|seal|location|cartouche", re.I)
REMAINS_WORDS = re.compile(r"mumm|skull|remains|corpse|skeleton|head_of_the_mummy", re.I)
# objects and flat pictures: fine to show, but not a face to animate
NOT_PORTRAIT = re.compile(r"coffin|sarcophag|canopic|stela|stele|false.?door|relief|king.?list|abydos_kl|block|ostrac|papyrus|axe|offering|table|tomb|wall|painting|group|family|halage|ciste", re.I)

def api(params):
    try:
        r = get("https://en.wikipedia.org/w/api.php", timeout=30,
                         params={"format": "json", "formatversion": 2, **params})
        return r.json() if r.ok else None
    except Exception:
        return None

def titles_for(name):
    name = (name or "").strip()
    # the full name, then the part before the brackets. Never the text inside the brackets:
    # "Ti (official)" must not search the page "official".
    t = [name] + ([name.split("(")[0].strip()] if "(" in name else [])
    return list(dict.fromkeys(x for x in t if x))

def find_page(name):
    """The person's Wikipedia page (follows redirects, skips disambiguation pages)."""
    for t in titles_for(name):
        d = api({"action": "query", "titles": t, "redirects": 1, "prop": "pageimages|pageprops", "piprop": "name"})
        page = (d or {}).get("query", {}).get("pages", [{}])[0]
        if page.get("missing") or "disambiguation" in (page.get("pageprops") or {}):
            continue
        return page.get("title"), page.get("pageimage")
    return None, None

def candidates(title, main_image):
    """Image files used on the page, main picture first, filtered to real photos."""
    d = api({"action": "query", "titles": title, "prop": "images", "imlimit": 100})
    files = [i["title"] for i in (d or {}).get("query", {}).get("pages", [{}])[0].get("images", [])]
    files = [f for f in files if re.search(r"\.(jpe?g|png|webp|tiff?)$", f, re.I) and not SKIP_WORDS.search(f)]
    main = None
    if main_image:
        main = "File:" + main_image.replace("_", " ")          # same spelling as the image list
        files = [main] + [f for f in files if f != main]
    if not files:
        return []
    info = api({"action": "query", "titles": "|".join(files[:40]), "prop": "imageinfo",
                "iiprop": "url|size|extmetadata", "iiurlwidth": WIDTH})
    by_title = {p["title"]: p for p in (info or {}).get("query", {}).get("pages", [])}
    out = []
    for f in files:
        ii = (by_title.get(f) or {}).get("imageinfo", [{}])[0]
        if not ii or min(ii.get("width", 0), ii.get("height", 0)) < 300:     # too small to animate
            continue
        meta = ii.get("extmetadata", {})
        text = lambda k: re.sub(r"<[^>]+>", "", (meta.get(k, {}).get("value") or "")).strip() or None
        desc = text("ImageDescription")
        out.append({"image_url": ii.get("thumburl") or ii.get("url"), "photo_page": ii.get("descriptionurl"),
                    "width": ii.get("thumbwidth") or ii.get("width"), "height": ii.get("thumbheight") or ii.get("height"),
                    "description": (desc or "")[:500] or None,
                    "photo_credit": (text("Artist") or "")[:300] or None, "photo_license": text("LicenseShortName"),
                    "looks_like_remains": bool(REMAINS_WORDS.search(f) or REMAINS_WORDS.search(desc or "")),
                    "not_portrait": bool(NOT_PORTRAIT.search(f)),
                    "is_main": f == main})
        if len(out) >= MAX_CANDIDATES:
            break
    return out

# --- face check (OpenCV). If OpenCV can't be loaded, the check is skipped and nobody is auto-animated.
try:
    import cv2
    import numpy as np
    FACE = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    EYES = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_eye.xml")
    if FACE.empty() or EYES.empty():
        raise RuntimeError("face model files not found (needs opencv-python-headless version 4)")
except Exception as e:
    cv2 = None
    print("Face check unavailable:", e)

MIN_FACE_SIZE = 0.15     # face width must be at least 15% of the picture's short side

def face_check(data):
    """Looks for front-facing faces in an image (bytes)."""
    empty = {"face_found": None, "faces": None, "face_size": None, "eyes_found": None,
             "face_x": None, "face_y": None, "face_w": None, "face_h": None}
    if cv2 is None:
        return empty
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_GRAYSCALE)
    if img is None:
        return empty
    h, w = img.shape
    if max(h, w) > 800:                                   # faster, same result
        f = 800 / max(h, w)
        img = cv2.resize(img, (int(w * f), int(h * f)))
        h, w = img.shape
    img = cv2.equalizeHist(img)
    min_side = int(min(h, w) * 0.08)
    faces = FACE.detectMultiScale(img, scaleFactor=1.1, minNeighbors=6, minSize=(min_side, min_side))
    if len(faces) == 0:
        return {**empty, "face_found": False, "faces": 0, "face_size": 0.0, "eyes_found": 0}
    faces = sorted(faces, key=lambda r: r[2] * r[3], reverse=True)
    x, y, fw, fh = faces[0]
    eyes = EYES.detectMultiScale(img[y:y + int(fh * 0.6), x:x + fw], scaleFactor=1.1, minNeighbors=6)
    return {"face_found": True,
            "faces": int(len(faces)),
            "face_size": round(float(fw) / min(h, w), 3),
            "eyes_found": int(min(len(eyes), 2)),
            "face_x": round(float(x) / w, 4), "face_y": round(float(y) / h, 4),
            "face_w": round(float(fw) / w, 4), "face_h": round(float(fh) / h, 4),
            "_main_dominates": len(faces) == 1 or (fw * fh) >= 2 * (faces[1][2] * faces[1][3])}

def good_for_animation(fc, looks_like_remains):
    """One clear front-facing face, big enough, and not human remains."""
    if not fc.get("face_found"):
        return False if fc.get("face_found") is False else None   # None = couldn't check
    return bool(fc["_main_dominates"] and fc["face_size"] >= MIN_FACE_SIZE and not looks_like_remains)
    # (the website checks every face again with an exact face finder before it animates it)

# COMMAND ----------

# Can this workspace download from Wikipedia / Wikimedia?
test = api({"action": "query", "titles": "Egypt"})
can_download = False
try:
    can_download = requests.get("https://upload.wikimedia.org/wikipedia/commons/thumb/f/fe/Flag_of_Egypt.svg/120px-Flag_of_Egypt.svg.png",
                                headers=HEADERS, timeout=20).ok
except Exception:
    pass
print("Wikipedia reachable:", test is not None, "| image downloads allowed:", can_download)
ONLINE = bool(test and can_download)
if not ONLINE:
    print("Wikipedia is blocked in this workspace: no new photos downloaded. Everyone keeps photo_only / no_photo.\n"
          "To get animation photos, run person_avatars_local.py on a laptop.")

# COMMAND ----------

# people already done with the current rules are skipped (rows from older rules are redone automatically)
done = set() if REDO else {r.person_id for r in spark.table("udjat.gold.person_avatar_candidate")
                           .filter(F.col("rules_version") >= RULES_VERSION).select("person_id").distinct().collect()}
people = [p for p in spark.table("udjat.gold.person").select("person_id", "person_key", "person_name").collect()
          if p.person_id not in done] if ONLINE else []
print(len(people), "people to process")

rows = []
for p in people:
    title, main = find_page(p.person_name)
    if not title:
        print(f"·  {p.person_name}: no Wikipedia page found")
        continue
    folder = f"{VOLUME}/{p.person_key}"
    os.makedirs(folder, exist_ok=True)
    got = 0
    next_no = 2                                   # photo 1 is always the main picture of the person's own page
    for c in candidates(title, main):
        if c["is_main"]:
            n = 1
        else:
            n, next_no = next_no, next_no + 1
        try:
            img = get(c["image_url"], timeout=60)
            img.raise_for_status()
        except Exception as e:
            print(f"   ! {p.person_name} #{n}: {e}")
            continue
        ext = os.path.splitext(urllib.parse.urlparse(c["image_url"]).path)[1].lower() or ".jpg"
        path = f"{folder}/{n}{ext}"
        with open(path, "wb") as fh:
            fh.write(img.content)
        fc = face_check(img.content)
        rows.append((p.person_id, p.person_key, p.person_name, n, path, c["image_url"], c["photo_page"],
                     c["width"], c["height"], c["description"], c["photo_credit"], c["photo_license"],
                     c["looks_like_remains"], fc["face_found"], fc["faces"], fc["face_size"], fc["eyes_found"],
                     good_for_animation(fc, c["looks_like_remains"] or c["not_portrait"]), None, RULES_VERSION,
                     fc["face_x"], fc["face_y"], fc["face_w"], fc["face_h"]))
        got += 1
        time.sleep(1)
    print(f"{'✓' if got else '·'}  {p.person_name}: {got} photos")
    time.sleep(1)

if rows:
    new = (spark.createDataFrame(rows, """person_id bigint, person_key string, person_name string, candidate_no int,
               file_path string, image_url string, photo_page string, width int, height int, description string,
               photo_credit string, photo_license string, looks_like_remains boolean, face_found boolean,
               faces int, face_size double, eyes_found int, good_for_animation boolean, chosen boolean, rules_version int,
               face_x double, face_y double, face_w double, face_h double""")
           .withColumn("downloaded_at", F.current_timestamp()))
    new.createOrReplaceTempView("new_candidates")
    spark.sql("""DELETE FROM udjat.gold.person_avatar_candidate
                 WHERE person_id IN (SELECT DISTINCT person_id FROM new_candidates)""")
    new.write.mode("append").saveAsTable("udjat.gold.person_avatar_candidate")
print(len(rows), "photos saved")

# COMMAND ----------

# MAGIC %sql
# MAGIC -- Automatic choice: for each person that nobody has chosen for yet, pick the good photo with the biggest face
# MAGIC MERGE INTO udjat.gold.person_avatar_candidate t
# MAGIC USING (
# MAGIC   SELECT person_id, candidate_no FROM (
# MAGIC     SELECT c.person_id, c.candidate_no,
# MAGIC            ROW_NUMBER() OVER (PARTITION BY c.person_id ORDER BY coalesce(c.eyes_found, 0) DESC, c.face_size DESC, c.candidate_no) AS rn
# MAGIC     FROM udjat.gold.person_avatar_candidate c
# MAGIC     WHERE c.good_for_animation
# MAGIC       AND c.candidate_no = 1      -- only the main picture of the person's page: other pictures often show someone else
# MAGIC       AND NOT EXISTS (SELECT 1 FROM udjat.gold.person_avatar_candidate c2
# MAGIC                       WHERE c2.person_id = c.person_id AND c2.chosen IS NOT NULL)
# MAGIC   ) WHERE rn = 1
# MAGIC ) s
# MAGIC ON t.person_id = s.person_id AND t.candidate_no = s.candidate_no
# MAGIC WHEN MATCHED THEN UPDATE SET chosen = true;

# COMMAND ----------

# MAGIC %sql
# MAGIC -- The photo each person talks with
# MAGIC CREATE OR REPLACE VIEW udjat.gold.person_avatar AS
# MAGIC SELECT person_id, person_key, person_name, file_path, image_url, photo_credit, photo_license, photo_page,
# MAGIC        face_x, face_y, face_w, face_h
# MAGIC FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY person_id ORDER BY candidate_no) AS rn
# MAGIC       FROM udjat.gold.person_avatar_candidate WHERE chosen)
# MAGIC WHERE rn = 1;
# MAGIC
# MAGIC -- What the website shows for each person: animate / photo_only / no_photo
# MAGIC CREATE OR REPLACE VIEW udjat.gold.person_media AS
# MAGIC WITH first_photo AS (
# MAGIC   SELECT * FROM (
# MAGIC     SELECT *, ROW_NUMBER() OVER (PARTITION BY person_id ORDER BY looks_like_remains, candidate_no) AS rn
# MAGIC     FROM udjat.gold.person_avatar_candidate)
# MAGIC   WHERE rn = 1
# MAGIC )
# MAGIC SELECT p.person_id, p.person_key, p.person_name,
# MAGIC        CASE WHEN a.person_id IS NOT NULL                              THEN 'animate'
# MAGIC             WHEN coalesce(p.photo_url, f.image_url) IS NOT NULL       THEN 'photo_only'
# MAGIC             ELSE 'no_photo' END                                       AS media_status,
# MAGIC        coalesce(a.image_url, p.photo_url, f.image_url)                AS photo_url,     -- picture to show
# MAGIC        a.file_path                                                    AS avatar_file,   -- picture to animate
# MAGIC        coalesce(a.photo_credit,  p.photo_credit,  f.photo_credit)     AS photo_credit,
# MAGIC        coalesce(a.photo_license, p.photo_license, f.photo_license)    AS photo_license,
# MAGIC        a.face_x, a.face_y, a.face_w, a.face_h                         -- face position in the animated photo
# MAGIC FROM udjat.gold.person p
# MAGIC LEFT JOIN udjat.gold.person_avatar a ON a.person_id = p.person_id
# MAGIC LEFT JOIN first_photo             f ON f.person_id = p.person_id;

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT media_status, count(*) AS people FROM udjat.gold.person_media GROUP BY media_status ORDER BY media_status;

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT person_name, media_status, photo_url FROM udjat.gold.person_media ORDER BY media_status, person_name;

# COMMAND ----------

# MAGIC %md
# MAGIC ## Changing the automatic choice
# MAGIC Look at a person's candidates (or browse **Catalog → udjat → gold → Volumes → person_avatars**):
# MAGIC ```sql
# MAGIC SELECT candidate_no, good_for_animation, face_size, looks_like_remains, image_url
# MAGIC FROM udjat.gold.person_avatar_candidate WHERE person_key = 'tutankhamun' ORDER BY candidate_no;
# MAGIC ```
# MAGIC - **Animate with another photo:**
# MAGIC   `UPDATE udjat.gold.person_avatar_candidate SET chosen = (candidate_no = 3) WHERE person_key = 'tutankhamun';`
# MAGIC - **Don't animate this person (photo only):**
# MAGIC   `UPDATE udjat.gold.person_avatar_candidate SET chosen = false WHERE person_key = 'tutankhamun';`
# MAGIC
# MAGIC Your choice is kept: the automatic choice only runs for people nobody has chosen for yet.
# MAGIC Never animate a photo of human remains (`looks_like_remains = true`). On the website, label animations as
# MAGIC "AI-animated reconstruction" and show `photo_credit` and `photo_license`.