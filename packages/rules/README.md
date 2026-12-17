# Detector reference

`compile(profiles, manual)` returns a scanner for a logical text unit. Results use UTF-16 offsets with an exclusive end. Overlapping intervals become one edit. A known detector takes priority over a manual rule. In editable documents each marker is the identifier in square brackets.

| Identifier | Profiles | Strategy | Example match | Example miss | Boundary |
| --- | --- | --- | --- | --- | --- |
| email | All | Unicode letters, digits and common punctuation around @, dotted domain | ana@example.test | ana@local | No quoted mailbox syntax |
| telefone | All | Common Brazilian and North American number groups with optional prefix | (31) 99999-0000 | 1234 | Long numeric IDs may resemble phones |
| cpf | LGPD | 11 digits and optional separators | 529.982.247-25 | 123.456.789 | Invalid check digits trigger review |
| cnpj | LGPD | 14 digits and optional separators | 11.222.333/0001-81 | AB.CDE.FGH/0001-81 | Numeric identifiers only, invalid checksums trigger review |
| iban | GDPR | Two uppercase letters, check digits and an alphanumeric body | GB82WEST12345698765432 | GB82 | No country-specific checksum validation |
| ip | GDPR | Dotted IPv4 octets or IPv6-like colon groups | 192.0.2.1 | 999.0.0.1 | IPv6 matching is heuristic |
| ssn | HIPAA | Nine digits with optional spaces or hyphens | 123-45-6789 | 123-456 | Does not verify issuance |
| prontuario | HIPAA | Medical record label followed by a 3–32 character value | MRN A42 | A42 | Label required, only the value is masked |
| personalizado | Manual | Fixed value or RE2 expression | DEMO-042 with `DEMO-[0-9]{3}` | DEMO-X | Each unit is scanned separately |

Fixed values are case-insensitive, including literal punctuation. Enter regex directly without enclosing slashes. RE2JS supports groups, classes, alternation and repetitions with linear-time matching for a fixed pattern. Regex is case-sensitive by default. Use `(?i)` for case-insensitive matching. Lookaround, backreferences, empty input and zero-width matches are rejected. A scan stops if more than 100,000 intervals are produced in one unit.

Word runs in the same paragraph are joined before matching. Cells remain independent. OCR joins words with a space. Profile selection is additive. These patterns do not establish legal compliance or guarantee anonymization.
