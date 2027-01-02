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
APP_DIR="${APP_DIR:-/opt/boti-test}"
DB_NAME="${DB_NAME:-boti_test}"
DB_USER="${DB_USER:-boti}"
DB_PASS="${DB_PASS:-$(openssl rand -hex 16)}"
REPO="${REPO:-61306130/yemot-ai}"
TEST_DOMAIN="${TEST_DOMAIN:?הגדר TEST_DOMAIN, למשל: export TEST_DOMAIN=test.example.com}"
GITHUB_TOKEN="${GITHUB_TOKEN:?הגדר GITHUB_TOKEN עם הרשאת read לריפו הפרטי}"

echo "==> עדכון חבילות והתקנות בסיס"
sudo apt-get update -y
sudo apt-get install -y curl git build-essential postgresql postgresql-contrib ufw debian-keyring debian-archive-keyring apt-transport-https

echo "==> Node.js 20 (LTS)"
if ! command -v node >/dev/null || [ "$(node -v | cut -c2-3)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "==> Caddy (HTTPS אוטומטי, תעודת SSL חינם)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
  sudo apt-get update -y && sudo apt-get install -y caddy
fi

echo "==> מסד נתונים Postgres מקומי (מבודד מהייצור)"
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE USER ${DB_USER} WITH PASSWORD '${DB_PASS}';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"

echo "==> שכפול הקוד אל ${APP_DIR}"
sudo mkdir -p "$APP_DIR"
sudo chown -R "$USER":"$USER" "$APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull
else
  git clone "https://x-access-token:${GITHUB_TOKEN}@github.com/${REPO}.git" "$APP_DIR"
fi
cd "$APP_DIR"

echo "==> קובץ סביבה (.env.local) — ממלאים את המפתחות ידנית אחרי ההרצה"
if [ ! -f .env.local ]; then
  cat > .env.local <<EOF
# --- מסד נתונים מקומי (מבודד) ---
DATABASE_URL=postgres://${DB_USER}:${DB_PASS}@localhost:5432/${DB_NAME}
# --- כתובת השרת הזה ---
PUBLIC_BASE_URL=https://${TEST_DOMAIN}
PROXY_ORIGIN=https://${TEST_DOMAIN}
# --- מפתחות AI (חינמיים) — למלא! ---
GROQ_API_KEY=
GEMINI_API_KEY=
# --- טוקן ימות של הקו הראשי (להעלאת קבצי קול). אותו טוקן, תיקיית קול משותפת ---
YEMOT_TOKEN=
# --- סוד פנימי כלשהו ---
PROXY_SECRET=$(openssl rand -hex 16)
# --- אתר הניהול (אופציונלי בניסוי) ---
ADMIN_PASSWORD=$(openssl rand -hex 8)
ADMIN_PATH=admin
# כיבוי חיבור Cloudflare בניסוי (לא צריך worker לשרת בדיקה אחד)
EOF
  echo "   נוצר .env.local — ערוך אותו ומלא GROQ_API_KEY / GEMINI_API_KEY / YEMOT_TOKEN"
fi

echo "==> התקנה ובנייה"
npm ci
npm run build

echo "==> שירות systemd שירוץ תמיד (boti-test)"
sudo tee /etc/systemd/system/boti-test.service >/dev/null <<EOF
[Unit]
Description=Boti test (Oracle)
After=network.target postgresql.service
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
sudo systemctl enable boti-test

echo "==> Caddy: הפניה מ-${TEST_DOMAIN} אל הפורט המקומי (כולל HTTPS אוטומטי)"
sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
${TEST_DOMAIN} {
  reverse_proxy localhost:3000
}
EOF
sudo systemctl restart caddy

echo "==> חומת אש: פתיחת 80/443 (כולל iptables — תקלה נפוצה ב-Oracle!)"
# Oracle Ubuntu חוסמת הכל חוץ מ-SSH ב-iptables. חייבים לפתוח 80/443 ידנית (בנוסף ל-Security List בקונסול).
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT || true
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT || true
sudo netfilter-persistent save 2>/dev/null || (sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save) || true
sudo ufw allow 80/tcp  2>/dev/null || true
sudo ufw allow 443/tcp 2>/dev/null || true

echo ""
echo "============================================================"
echo "  כמעט מוכן! עכשיו:"
echo "  1) ערוך ${APP_DIR}/.env.local ומלא: GROQ_API_KEY, GEMINI_API_KEY, YEMOT_TOKEN"
echo "  2) הפעל:  sudo systemctl start boti-test"
echo "  3) בדוק:  curl -I https://${TEST_DOMAIN}/connect"
echo "  סיסמת מסד הנתונים שנוצרה: ${DB_PASS}"
echo "============================================================"
