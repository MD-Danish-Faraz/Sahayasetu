#!/bin/sh
# SahayaSetu one-click demo (Mac / Linux). Double-click or run:  sh start-demo.sh
cd "$(dirname "$0")/sahayasetu-backend" || exit 1
if ! command -v node >/dev/null 2>&1; then echo "Please install Node.js (the LTS version) from https://nodejs.org and run this again."; exit 1; fi
SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
if [ ! -f .env ]; then
  {
    echo "DB_CLIENT=sqlite"
    echo "PORT=4000"
    echo "NODE_ENV=development"
    echo "JWT_SECRET=$SECRET"
    echo "CLIENT_ORIGIN=http://localhost:4000"
    echo "DISABLE_SCHEDULER=true"
    echo "ADMIN_SEED_EMAIL=admin@sahayasetu.demo"
    echo "ADMIN_SEED_PASSWORD=Admin@123"
  } > .env
fi
echo "Installing (first time only, about a minute)..."
npm install --no-audit --no-fund || exit 1
npm run migrate && npm run seed && npm run demo-data || exit 1
echo ""
echo "=============================================================="
echo "  SahayaSetu is running.  Open:  http://localhost:4000"
echo "  Student demo login : demo.student@sahayasetu.demo / Demo@1234"
echo "  Admin demo login   : admin@sahayasetu.demo / Admin@123"
echo "  (press Ctrl+C in this window to stop)"
echo "=============================================================="
if command -v open >/dev/null 2>&1; then (sleep 2; open http://localhost:4000) & fi
if command -v xdg-open >/dev/null 2>&1; then (sleep 2; xdg-open http://localhost:4000) >/dev/null 2>&1 & fi
npm start
