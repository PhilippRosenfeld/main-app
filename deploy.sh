#!/bin/bash
# Usage: ./deploy.sh [public|lan|all]   (default: all)
#   public  the public site with demo finance data   -> apps/main-app
#   lan     the home network build with live finance -> apps/main-app-lan
set -euo pipefail

RASPBERRY="mezzanine@raspberrypi"
DEPLOY_DIR="/home/mezzanine/apps"
TARGET="${1:-all}"

deploy() {
  local configuration="$1" name="$2"

  echo "Building $name ($configuration)..."
  ng build --configuration "$configuration" --output-path "dist/$name"

  echo "Copying $name to Raspberry..."
  ssh "$RASPBERRY" "mkdir -p $DEPLOY_DIR/$name"
  scp -r "dist/$name/browser/"* "$RASPBERRY:$DEPLOY_DIR/$name/"
}

echo "Deploying version $(node -p "require('./package.json').version") ($TARGET)"

case "$TARGET" in
  public) deploy production main-app ;;
  lan) deploy production,lan main-app-lan ;;
  all)
    deploy production main-app
    deploy production,lan main-app-lan
    ;;
  *)
    echo "Usage: $0 [public|lan|all]" >&2
    exit 1
    ;;
esac

echo "Done!"
