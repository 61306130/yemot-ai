#!/usr/bin/env bash
# ============================================================================
# הקמת בוטי ניסיוני על שרת Oracle Cloud "Always Free" (חינם לגמרי)
# Ubuntu 22.04/24.04 ARM (Ampere). מבודד מהייצור: Postgres מקומי משלו, דומיין משלו.
# הרצה:   bash setup.sh
# דורש:   GITHUB_TOKEN (לשכפול הריפו הפרטי) ו-TEST_DOMAIN (דומיין/תת-דומיין לשרת הזה)
# כלום כאן לא נוגע בייצור (Vercel / ה-DB הקיים / הקו הראשי).
# ============================================================================
set -euo pipefail

# ---- הגדרות (אפשר לערוך, או להעביר כמשתני סביבה) ----
APP_DIR="${APP_DIR:-/opt/boti}"
REPO="${REPO:-61306130/yemot-ai}"
GITHUB_TOKEN="${GITHUB_TOKEN:?הגדר GITHUB_TOKEN עם הרשאת read לריפו הפרטי}"
# מחרוזת החיבור למסד הקיים (Supabase). אם ריק - נשאיר ריק ב-.env וימלאו אחר כך.
DATABASE_URL="${DATABASE_URL:-}"
# דומיין אופציונלי: אם מוגדר -> Caddy + HTTPS. אם ריק -> מריצים על פורט 3000 (http) לבדיקת בסיס.
TEST_DOMAIN="${TEST_DOMAIN:-}"
PUBLIC_IP="$(curl -s ifconfig.me || echo '')"

echo "==> עדכון חבילות והתקנות בסיס"
sudo apt-get update -y
# אין צורך ב-postgres מקומי — המסד הוא Supabase מרוחק. חוסכים זיכרון בשרת קטן.
sudo apt-get install -y curl git build-essential ufw debian-keyring debian-archive-keyring apt-transport-https

echo "==> swap (קריטי לשרת 1GB כמו E2.1.Micro — אחרת ה-build נכשל בזיכרון)"
TOTAL_MB="$(free -m | awk '/^Mem:/{print $2}')"
if [ "${TOTAL_MB:-0}" -lt 2000 ] && [ ! -f /swapfile ]; then
  sudo fallocate -l 3G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=3072
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  echo "   נוצר swap של 3GB"
else
  echo "   מדלגים על swap (מספיק זיכרון או שכבר קיים)"
fi

echo "==> Node.js 20 (LTS)"
if ! command -v node >/dev/null || [ "$(node -v | cut -c2-3)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

if [ -n "$TEST_DOMAIN" ]; then
  echo "==> Caddy (HTTPS אוטומטי) — כי הוגדר דומיין"
  if ! command -v caddy >/dev/null; then
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
    sudo apt-get update -y && sudo apt-get install -y caddy
  fi
else
  echo "==> בלי דומיין — מדלגים על Caddy (בסיס על פורט 3000, http)"
fi

echo "==> שכפול הקוד אל ${APP_DIR}"
sudo mkdir -p "$APP_DIR"
sudo chown -R "$USER":"$USER" "$APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull
else
  git clone "https://x-access-token:${GITHUB_TOKEN}@github.com/${REPO}.git" "$APP_DIR"
fi
cd "$APP_DIR"

echo "==> קובץ סביבה (.env.local)"
BASE_URL="${TEST_DOMAIN:+https://$TEST_DOMAIN}"; BASE_URL="${BASE_URL:-http://${PUBLIC_IP}:3000}"
if [ ! -f .env.local ]; then
  cat > .env.local <<EOF
# --- מסד הנתונים הקיים (Supabase) — כל הנתונים נשארים! ---
DATABASE_URL=${DATABASE_URL}
# --- כתובת השרת הזה ---
PUBLIC_BASE_URL=${BASE_URL}
PROXY_ORIGIN=${BASE_URL}
# --- מפתחות AI (חינמיים) — למלא! ---
GROQ_API_KEY=
GEMINI_API_KEY=
# --- טוקן ימות של הקו הראשי (להעלאת קבצי קול) ---
YEMOT_TOKEN=
# --- סוד פנימי ---
PROXY_SECRET=$(openssl rand -hex 16)
# --- אתר ניהול ---
ADMIN_PASSWORD=$(openssl rand -hex 8)
ADMIN_PATH=admin
EOF
  echo "   נוצר .env.local"
else
  echo "   .env.local כבר קיים — לא דורסים. עדכן ידנית אם צריך."
fi

echo "==> התקנה ובנייה"
npm ci
NODE_OPTIONS="--max-old-space-size=1536" npm run build

echo "==> שירות systemd שירוץ תמיד (boti)"
sudo tee /etc/systemd/system/boti.service >/dev/null <<EOF
[Unit]
Description=Boti (Oracle)
After=network.target
[Service]
WorkingDirectory=${APP_DIR}
ExecStart=$(command -v npm) start
Restart=always
RestartSec=3
Environment=PORT=3000
EnvironmentFile=${APP_DIR}/.env.local
User=${USER}
[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable boti
sudo systemctl restart boti

echo "==> חומת אש (iptables — תקלה נפוצה ב-Oracle!)"
# Oracle Ubuntu חוסמת הכל חוץ מ-SSH. פותחים את הפורטים הדרושים.
for p in 80 443 3000; do sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport $p -j ACCEPT 2>/dev/null || true; done
sudo netfilter-persistent save 2>/dev/null || (sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save) || true
for p in 80 443 3000; do sudo ufw allow $p/tcp 2>/dev/null || true; done

if [ -n "$TEST_DOMAIN" ]; then
  echo "==> Caddy: ${TEST_DOMAIN} -> localhost:3000 (HTTPS אוטומטי)"
  sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
${TEST_DOMAIN} {
  reverse_proxy localhost:3000
}
EOF
  sudo systemctl restart caddy
fi

echo ""
echo "============================================================"
echo "  השרת רץ! (boti.service)"
echo "  בדיקת בסיס:   curl -I ${BASE_URL}/connect   (אמור להחזיר 200)"
echo "  לוג חי:        sudo journalctl -u boti -f"
echo "  להוספת מפתחות: ערוך ${APP_DIR}/.env.local (GROQ/GEMINI/YEMOT_TOKEN) ואז: sudo systemctl restart boti"
echo "============================================================"
