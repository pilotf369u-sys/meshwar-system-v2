#!/usr/bin/env bash
# KINTO G16 only — emergency rollback for NEW employee instruction Edge functions.
# This script NEVER deletes the Supabase project, tables, storage, orders,
# legacy kinto-payment-security-g16, or kinto-payment-p5.
# REQUIREMENTS: Supabase CLI logged in, project linked, operator approval.
set -euo pipefail
PROJECT_REF="hsmmbloouskqdnptiiad"
EXPECTED="DELETE-G16-NEW-FUNCTIONS-ONLY"
if [[ "${1:-}" != "$EXPECTED" ]]; then
  echo "Dry run. New functions that CAN be deleted after approval:"
  printf '%s\n' \
    "  kinto-g16-employee-manual-cards-read-v1" \
    "  kinto-g16-employee-order-context-read-v1" \
    "  kinto-g16-employee-instructions-read-v1"
  echo "To execute, pass: $EXPECTED"
  exit 0
fi
if ! command -v supabase >/dev/null 2>&1; then
  echo "Supabase CLI unavailable; no changes made." >&2
  exit 1
fi
read -r -p "Type exact project reference $PROJECT_REF to confirm: " confirm
[[ "$confirm" == "$PROJECT_REF" ]] || { echo "Canceled"; exit 1; }
for slug in \
  kinto-g16-employee-manual-cards-read-v1 \
  kinto-g16-employee-order-context-read-v1 \
  kinto-g16-employee-instructions-read-v1; do
  echo "Deleting only newly deployed G16 Edge function: $slug"
  supabase functions delete "$slug" --project-ref "$PROJECT_REF"
done
echo "G16-only Edge rollback completed. Verify dashboard. No SQL migrations have been introduced by the G16 employee functions."
