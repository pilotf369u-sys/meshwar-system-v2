#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${RUNNER_TEMP:-/tmp}/KintoPreview.app"
SDK="$(xcrun --sdk iphonesimulator --show-sdk-path)"
mkdir -p "$OUT"
cp "$ROOT/mobile/ios/PrivacyInfo.xcprivacy" "$OUT/"
cp "$ROOT/mobile/ios/Preview-Info.plist" "$OUT/Info.plist"
cp "$ROOT/mobile/ios/account-deletion/ios-deletion-candidate.js" "$OUT/"
cp "$ROOT"/mobile/ios/Resources/*-reader.js "$OUT/"
cp "$ROOT/mobile/ios/Resources/kinto-global-pricing-core-v1.js" "$OUT/"
cp "$ROOT/mobile/ios/Resources/pricing-fixture.json" "$OUT/"
cp "$ROOT"/mobile/ios/Resources/fixture-*.html "$OUT/"
cp "$ROOT/mobile/ios/Resources/invoice-mobile.css" "$OUT/"
# Synthetic simulator checks reuse the same website scripts as the Android flow.
cp "$ROOT/js/kinto-world-core-v1.js" "$ROOT/js/kinto-world-workspace-v1.js" "$OUT/"
for arch in arm64 x86_64; do
xcrun swiftc -parse-as-library -sdk "$SDK" -target "${arch}-apple-ios15.0-simulator" \
  "$ROOT/mobile/ios/Sources/KintoURLPolicy.swift" "$ROOT/mobile/ios/Sources/WorldOrderHandoff.swift" "$ROOT/mobile/ios/Sources/PendingWorldOrder.swift" "$ROOT/mobile/ios/Sources/ProductReviewService.swift" "$ROOT/mobile/ios/Sources/InvoiceDocumentController.swift" "$ROOT/mobile/ios/Sources/IsolationTestController.swift" "$ROOT/mobile/ios/Sources/ReaderTestController.swift" "$ROOT/mobile/ios/Sources/KintoPreview.swift" \
  -o "$OUT.$arch"
done
xcrun lipo -create "$OUT.arm64" "$OUT.x86_64" -output "$OUT/KintoPreview"
codesign --force --sign - "$OUT"
echo "$OUT"
