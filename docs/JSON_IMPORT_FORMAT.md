# CCRS-006 — Reusable feedback assistance

Upload one UTF-8 JSON file up to 10 MiB (10,485,760 bytes). The following
example shows the complete contract. All fields are required. Extra fields,
including tenant IDs and database references, are rejected.

```json
{
  "categories": ["food_experience", "interior_ambience"],
  "totalDrafts": 2,
  "drafts": [
    {
      "draftId": "HS0001",
      "language": "english",
      "category": "food_experience",
      "text": "Describe your actual experience with the food.",
      "keywords": ["food", "taste"],
      "isUsed": false
    },
    {
      "draftId": "HS0002",
      "language": "hinglish",
      "category": "interior_ambience",
      "text": "Seating aur atmosphere ka apna experience batayein.",
      "keywords": ["seating", "ambience"],
      "isUsed": false
    }
  ]
}
```

| Field | Validation |
| --- | --- |
| categories | Array of at most 100 unique nonblank string identifiers |
| totalDrafts | Integer equal to the number of drafts, from 0 through 10,000 |
| drafts | Array of at most 10,000 objects |
| draftId | Nonblank string, unique within the replacement inventory |
| language | english, hindi or hinglish |
| category | One of the declared category identifiers |
| text | Nonblank string of at most 1,000 Unicode code points |
| keywords | Array of up to 20 strings |
| isUsed | JSON boolean |

Identifiers are trimmed and case-sensitive. A new batch may reuse an earlier
batch's draftId. Content comparison uses Unicode NFKC normalization, trimmed
and collapsed whitespace and lowercase across all categories and languages.
Original text is retained. Duplicate records invalidate the entire replacement.

Use prompts that help customers describe genuine experiences. Never import
fabricated reviews or recycle customer-specific feedback. The isUsed flag
does not establish that a Google review was published.

See [preview and replacement](API_CONTRACT.md#ccrs-006--inventory-imports).
Confirming a zero-draft inventory clears existing drafts for that client.

## Browser compatibility

Category identifiers and draft IDs must be well-formed Unicode with 1–256 UTF-16 code units after trimming and no control characters. Categories cannot be . or .. because browsers normalize those path segments.

Matching normalized text stays used across replacements for the same client, including when an intermediate batch omitted it. Setting isUsed to false cannot undo recorded usage. An authorized reset releases current usage and allows omitted prompts to return on a later import. An incoming true flag always marks that entry used.
