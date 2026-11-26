@echo off
cd /d "%~dp0\..\server"
npx tsx scripts/seed.ts %*
