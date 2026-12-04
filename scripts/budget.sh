#!/usr/bin/env bash
# 建立「蘑菇達人」每月預算警示（只寄信通知，不會停服務）
# 用法（Cloud Shell）：bash scripts/budget.sh
set -e
P=pikmin-timer-942ba
BA=$(gcloud billing projects describe "$P" --format='value(billingAccountName)' | sed 's#billingAccounts/##')
CUR=$(gcloud billing accounts describe "$BA" --format='value(currencyCode)' 2>/dev/null || true)
[ -z "$CUR" ] && CUR=USD
echo "billing=$BA currency=$CUR"
gcloud services enable billingbudgets.googleapis.com --project "$P"
if gcloud billing budgets list --billing-account="$BA" --format='value(displayName)' | grep -q "mogu-daren"; then
  echo "budget already exists"; exit 0
fi
if [ "$CUR" = "TWD" ]; then AMT=600; else AMT=20; fi
# 25% / 50% / 100% 實際花費，以及預測會超過 100% 時各寄一次信
gcloud billing budgets create --billing-account="$BA" \
  --display-name="mogu-daren monthly" \
  --budget-amount="${AMT}${CUR}" \
  --filter-projects="projects/$P" \
  --threshold-rule=percent=0.25 \
  --threshold-rule=percent=0.5 \
  --threshold-rule=percent=1.0 \
  --threshold-rule=percent=1.0,basis=forecasted-spend
gcloud billing budgets list --billing-account="$BA" --format='table(displayName,amount.specifiedAmount.units,amount.specifiedAmount.currencyCode)'
echo BUDGET_DONE
