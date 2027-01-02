#!/usr/bin/env bash
# ============================================================================
# תפיסת שרת "Always Free" באורקל באופן אוטומטי (A1.Flex או E2.1.Micro)
# מריצים בתוך Oracle Cloud Shell (כבר מחובר לחשבון — לא צריך סודות).
# הסקריפט מכין רשת (VCN/Subnet/שער אינטרנט/פורטים פתוחים), יוצר מפתח SSH,
# ואז מנסה שוב ושוב ליצור שרת עד שמתפנה מלאי. בסוף מדפיס את ה-IP הציבורי.
#   הרצה:   bash oci-autolaunch.sh
#   לעצור:  Ctrl+C
# ============================================================================
set -uo pipefail

NAME="Boti"
KEY="$HOME/.ssh/boti"
COMPARTMENT="${OCI_TENANCY:-}"
[ -z "$COMPARTMENT" ] && COMPARTMENT="$(oci iam compartment list --query 'data[0]."compartment-id"' --raw-output 2>/dev/null)"
[ -z "$COMPARTMENT" ] && { echo "לא נמצא compartment. ודא שאתה ב-Cloud Shell."; exit 1; }
echo "==> Compartment: $COMPARTMENT"

# ---- 1) מפתח SSH (נוצר פעם אחת, נשאר ב-Cloud Shell כדי להתחבר אחר כך) ----
if [ ! -f "$KEY.pub" ]; then
  ssh-keygen -t rsa -b 2048 -f "$KEY" -N "" -q
  echo "==> נוצר מפתח SSH: $KEY"
fi

# ---- 2) Availability Domain ----
AD="$(oci iam availability-domain list --compartment-id "$COMPARTMENT" --query 'data[0].name' --raw-output)"
echo "==> AD: $AD"

# ---- 3) רשת (VCN) ----
VCN_ID="$(oci network vcn list -c "$COMPARTMENT" --display-name boti-vcn --query 'data[0].id' --raw-output 2>/dev/null)"
if [ -z "$VCN_ID" ] || [ "$VCN_ID" = "null" ]; then
  VCN_ID="$(oci network vcn create -c "$COMPARTMENT" --display-name boti-vcn --cidr-blocks '["10.0.0.0/16"]' --wait-for-state AVAILABLE --query 'data.id' --raw-output)"
  echo "==> נוצר VCN"
fi

# ---- 4) שער אינטרנט ----
IGW_ID="$(oci network internet-gateway list -c "$COMPARTMENT" --vcn-id "$VCN_ID" --query 'data[0].id' --raw-output 2>/dev/null)"
if [ -z "$IGW_ID" ] || [ "$IGW_ID" = "null" ]; then
  IGW_ID="$(oci network internet-gateway create -c "$COMPARTMENT" --vcn-id "$VCN_ID" --is-enabled true --display-name boti-igw --wait-for-state AVAILABLE --query 'data.id' --raw-output)"
fi

# ---- 5) טבלת ניתוב -> שער אינטרנט ----
RT_ID="$(oci network vcn get --vcn-id "$VCN_ID" --query 'data."default-route-table-id"' --raw-output)"
oci network route-table update --rt-id "$RT_ID" --force \
  --route-rules '[{"destination":"0.0.0.0/0","destinationType":"CIDR_BLOCK","networkEntityId":"'"$IGW_ID"'"}]' >/dev/null
echo "==> ניתוב הוגדר"

# ---- 6) פתיחת פורטים 22/80/443/3000 ----
SL_ID="$(oci network vcn get --vcn-id "$VCN_ID" --query 'data."default-security-list-id"' --raw-output)"
oci network security-list update --security-list-id "$SL_ID" --force \
  --egress-security-rules '[{"protocol":"all","destination":"0.0.0.0/0"}]' \
  --ingress-security-rules '[
    {"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":22,"max":22}}},
    {"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":80,"max":80}}},
    {"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":443,"max":443}}},
    {"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":3000,"max":3000}}}
  ]' >/dev/null
echo "==> פורטים נפתחו (22/80/443/3000)"

# ---- 7) Subnet ציבורי ----
SUBNET_ID="$(oci network subnet list -c "$COMPARTMENT" --vcn-id "$VCN_ID" --display-name boti-subnet --query 'data[0].id' --raw-output 2>/dev/null)"
if [ -z "$SUBNET_ID" ] || [ "$SUBNET_ID" = "null" ]; then
  SUBNET_ID="$(oci network subnet create -c "$COMPARTMENT" --vcn-id "$VCN_ID" --display-name boti-subnet --cidr-block 10.0.1.0/24 --prohibit-public-ip-on-vnic false --wait-for-state AVAILABLE --query 'data.id' --raw-output)"
fi
echo "==> Subnet: $SUBNET_ID"

# ---- 8) מציאת image של Ubuntu 22.04 לכל shape ----
get_image() {
  oci compute image list -c "$COMPARTMENT" \
    --operating-system "Canonical Ubuntu" --operating-system-version "22.04" \
    --shape "$1" --sort-by TIMECREATED --query 'data[0].id' --raw-output 2>/dev/null
}
IMG_A1="$(get_image VM.Standard.A1.Flex)"
IMG_MICRO="$(get_image VM.Standard.E2.1.Micro)"
echo "==> image A1:    ${IMG_A1:-none}"
echo "==> image Micro: ${IMG_MICRO:-none}"

launch() { # $1 shape  $2 image  $3 shape-config(json|"")
  local args=(--availability-domain "$AD" -c "$COMPARTMENT" --shape "$1" \
    --subnet-id "$SUBNET_ID" --assign-public-ip true --image-id "$2" \
    --display-name "$NAME" --ssh-authorized-keys-file "$KEY.pub" \
    --wait-for-state RUNNING --query 'data.id' --raw-output)
  [ -n "$3" ] && args+=(--shape-config "$3")
  oci compute instance launch "${args[@]}" 2>/tmp/boti_err
}

PAUSE=90   # המתנה בסיסית בין ניסיונות (שניות)
handle_err() { # קובע כמה להמתין לפי סוג השגיאה ומחזיר את זמן ההמתנה ב-WAIT
  WAIT=$PAUSE
  if grep -qi "capacity" /tmp/boti_err; then echo "   אין מלאי כרגע"; return 0; fi
  if grep -qiE "TooManyRequests|429|Too many|Rate" /tmp/boti_err; then echo "   יותר מדי בקשות — מאט"; WAIT=200; return 0; fi
  echo "   שגיאה:"; head -c 400 /tmp/boti_err; echo; return 0
}

echo ""
echo "==> מתחיל לולאת ניסיונות (מחזור מנסה A1 ואז Micro, לאט כדי לא להיחסם)."
echo "==> רץ ברקע — בטוח גם אם מתנתקים. לולאה עד שמתפנה שרת."
n=0; INST=""
while true; do
  n=$((n+1)); ts="$(date +%H:%M:%S)"
  if [ -n "${IMG_A1:-}" ] && [ "$IMG_A1" != "null" ]; then
    echo "[$n $ts] מנסה A1.Flex (1 OCPU / 6GB)..."
    if INST="$(launch VM.Standard.A1.Flex "$IMG_A1" '{"ocpus":1,"memoryInGBs":6}')"; then echo "  ✓ הצלחה A1!"; break; fi
    handle_err; sleep "$WAIT"
  fi
  if [ -n "${IMG_MICRO:-}" ] && [ "$IMG_MICRO" != "null" ]; then
    echo "[$n $ts] מנסה E2.1.Micro (1GB)..."
    if INST="$(launch VM.Standard.E2.1.Micro "$IMG_MICRO" '')"; then echo "  ✓ הצלחה Micro!"; break; fi
    handle_err; sleep "$WAIT"
  fi
done

IP="$(oci compute instance list-vnics --instance-id "$INST" --query 'data[0]."public-ip"' --raw-output)"
echo ""
echo "============================================================"
echo "  🎉 השרת רץ!"
echo "  Instance OCID: $INST"
echo "  IP ציבורי:     $IP"
echo ""
echo "  להתחברות לשרת (מכאן, מ-Cloud Shell):"
echo "     ssh -i ~/.ssh/boti ubuntu@$IP"
echo "============================================================"
echo "$IP" > "$HOME/boti_ip.txt"
