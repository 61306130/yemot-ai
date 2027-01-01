# בוטי ניסיוני על Oracle Cloud (חינם) — מדריך למוצאי שבת

מטרה: להקים **עותק ניסיוני** של בוטי על שרת Oracle "Always Free" (חינם לגמרי), ולחבר אותו
לקו הראשי בשלוחה **7 ← 6** בלבד — כדי לבדוק בלי לגעת בשום דבר קיים.

**בידוד מלא:** שרת חדש משלו, מסד נתונים Postgres משלו, דומיין משלו, ושלוחה נפרדת.
הייצור (Vercel, ה-DB הקיים, שלוחות 1–6 הרגילות) לא מושפע בכלל.

---

## שלב 1 — פתיחת שרת Oracle Always Free (פעם אחת)

1. הירשם ל-Oracle Cloud Free Tier: https://www.oracle.com/cloud/free/
   (דורש כרטיס לאימות בלבד — לא מחייבים. בחר **Always Free**.)
2. צור Instance:
   - Shape: **Ampere A1 (ARM)** — עד 4 OCPU + 24GB RAM חינם לנצח.
   - Image: **Ubuntu 22.04** (או 24.04).
   - שמור את מפתח ה-SSH.
3. ב-Networking → Security List → פתח פורטים **80** ו-**443** (Ingress, 0.0.0.0/0).
4. התחבר: `ssh ubuntu@<IP-של-השרת>`

## שלב 2 — דומיין לשרת הבדיקה

צריך תת-דומיין שמצביע ל-IP של השרת (A record). למשל `test.chatphone.site`.
ב-Cloudflare/GoDaddy: הוסף רשומת **A** → ה-IP של Oracle (DNS only / לא פרוקסי בהתחלה).

## שלב 3 — הרצת ההקמה

```bash
export TEST_DOMAIN=test.chatphone.site          # הדומיין שהגדרת
export GITHUB_TOKEN=ghp_xxx                       # טוקן GitHub עם הרשאת read לריפו
curl -fsSL https://raw.githubusercontent.com/61306130/yemot-ai/HEAD/deploy/oracle/setup.sh -o setup.sh
bash setup.sh
```

(או העתק את הקוד ידנית אם אינך רוצה טוקן.)

הסקריפט מתקין Node, Postgres, Caddy (HTTPS אוטומטי), מקים DB מבודד, בונה ומריץ את האפליקציה.

## שלב 4 — מילוי מפתחות

ערוך `/opt/boti-test/.env.local` ומלא:
- `GROQ_API_KEY` — מפתח חינם מ-https://console.groq.com (תמלול + תשובות)
- `GEMINI_API_KEY` — מפתח חינם מ-https://aistudio.google.com (גיבוי)
- `YEMOT_TOKEN` — הטוקן של הקו הראשי (בפורמט `מספר:סיסמה`) — להעלאת קבצי קול

ואז:
```bash
sudo systemctl start boti-test
curl -I https://test.chatphone.site/connect     # אמור להחזיר 200
```

## שלב 5 — חיבור השלוחה הניסיונית (7 ← 6) בימות

בקו הראשי, **בלי לגעת בשלוחות 1–6 הקיימות**:
1. צור שלוחה **7** כתפריט (type=menu) — "בדיקות".
2. בתוכה, שלוחה **7/6** כ-API שמצביעה לשרת הניסיוני:
   ```
   type=api
   title=בוטי ניסיוני
   api_link=https://test.chatphone.site/api/yemot
   ```
3. התקשר לקו → הקש **7** ואז **6** → תגיע לבוטי שרץ על Oracle.

כך שלוחות 1–6 הרגילות ממשיכות כרגיל על Vercel, ורק 7←6 בודקת את Oracle.

---

## מה הלאה (כשעובד)

- משווים יציבות ועלות מול הייצור.
- אם מצליח — מעבירים בהדרגה שלוחות לכתובת ה-Oracle, או מפנים את הקו הראשי לשם.
- אפשר להוסיף גיבוי: שני שרתים + Caddy/Cloudflare מול שניהם.

## בטיחות ובידוד
- ה-DB של הבדיקה נפרד לגמרי (Postgres מקומי על Oracle) — לא נוגע בנתוני הייצור.
- משתמש ב-`YEMOT_TOKEN` רק כדי להעלות קבצי קול לתיקייה המשותפת — לא משנה שלוחות.
- אין כאן שום חיבור ל-Vercel או ל-worker של Cloudflare של הייצור.
