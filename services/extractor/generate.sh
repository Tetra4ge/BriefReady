#!/bin/sh
# Python models from the exported JSON Schemas. Never edit generated/ by hand.
set -e
cd "$(dirname "$0")"
schemas=../../packages/contracts/schemas
rm -rf generated && mkdir -p generated && touch generated/.gitkeep
ls "$schemas"/*.json >/dev/null 2>&1 || { echo "No schemas to generate from"; exit 0; }
uvx --from datamodel-code-generator==0.35.0 datamodel-codegen \
  --input "$schemas" --input-file-type jsonschema \
  --output-model-type pydantic_v2.BaseModel --disable-timestamp \
  --target-python-version 3.12 --output generated
