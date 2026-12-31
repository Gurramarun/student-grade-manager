#!/usr/bin/env bash
# Runs on the EC2 instance (through SSM). Pulls the image and restarts the stack.
# Usage: deploy.sh <ecr-image-uri>
set -euo pipefail

IMAGE="${1:?Usage: deploy.sh <ecr-image-uri>}"
REGION="ap-southeast-2"
APP_DIR="/opt/sgm"
REGISTRY="${IMAGE%%/*}"

cd "$APP_DIR"

aws ecr get-login-password --region "$REGION" \
  | docker login --username AWS --password-stdin "$REGISTRY"

DB_HOST="$(cat db-host)"
SECRET_JSON="$(aws secretsmanager get-secret-value --region "$REGION" \
  --secret-id "$(cat db-secret-arn)" --query SecretString --output text)"
SESSION_SECRET="$(aws ssm get-parameter --region "$REGION" --with-decryption \
  --name /sgm/session-secret --query Parameter.Value --output text)"

umask 077
SECRET_JSON="$SECRET_JSON" DB_HOST="$DB_HOST" SESSION_SECRET="$SESSION_SECRET" python3 - <<'PY' > .env.new
import json, os
secret = json.loads(os.environ["SECRET_JSON"])
values = {
    "DB_HOST": os.environ["DB_HOST"],
    "DB_NAME": "gradebook",
    "DB_USER": secret["username"],
    "DB_PASSWORD": secret["password"],
    "SESSION_SECRET": os.environ["SESSION_SECRET"],
}
for key, value in values.items():
    if "\n" in value:
        raise SystemExit(f"{key} contains a newline")
    print(f"{key}={value}")
PY
mv .env.new .env

export APP_IMAGE="$IMAGE"
docker compose -f compose.prod.yaml pull
docker compose -f compose.prod.yaml up -d --remove-orphans
docker image prune -f >/dev/null

for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1/api/readyz >/dev/null; then
    echo "Deployment healthy: $IMAGE"
    exit 0
  fi
  sleep 3
done
echo "Deployment failed health check" >&2
docker compose -f compose.prod.yaml logs --tail 50 >&2
exit 1
