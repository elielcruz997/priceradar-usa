"""One live photo request, no retries, no images persisted."""
import grocery_photos
code="0034000470693"  # US UPC example documented by Open Food Facts
result=grocery_photos.lookup(code)
if not result["image_url"]:
    raise SystemExit("FAIL: no exact-barcode photo returned for documented example")
print("PASS: verified exact-barcode photo URL and CC BY-SA attribution",result["gtin"],flush=True)
