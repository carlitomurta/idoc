# Detector reference

`compile(profiles, manual)` returns a scanner for a logical text unit. Results use UTF-16 offsets with an exclusive end. Overlapping intervals become one edit. A known detector takes priority over a manual rule. In editable documents each marker is the identifier in square brackets.

| Identifier | Profiles | Strategy | Example match | Example miss | Boundary |
| --- | --- | --- | --- | --- | --- |
| email | All | Unicode letters, digits and common punctuation around @, dotted domain | ana@example.test | ana@local | No quoted mailbox syntax |
| telefone | All | Common Brazilian and North American number groups with optional prefix | (31) 99999-0000 | 1234 | Long numeric IDs may resemble phones |
| data_de_nascimento | All | Labeled calendar date, numeric or with a month in English or Portuguese | DOB 1990-12-31 | Due 1990-12-31 | Four-digit year, no age check |
| rg | LGPD | Labeled regional ID with optional state prefix and final check character | RG 12.345.678-X | Order 123456789 | Formats vary by issuing state |
| registro_academico | LGPD | Labeled academic registration number, including RA and student ID | Registro Acadêmico: 87654321 | Order 87654321 | 5–14 digits, optional short letter prefix and check character |
| usuario | Credentials | Username, login or usuário label | Login: demo_user | demo_user | Requires a label |
| senha | Credentials | Password, passwd, pwd, passphrase or senha label | Senha: "demo phrase" | Password reset | Use quotes for spaces |
| credencial | Credentials | Key, token, bearer or secret labels and JWT-shaped values | API key: sample-only | sample-only | Does not validate or use credentials |
| cpf | LGPD | 11 digits and optional separators | 529.982.247-25 | 123.456.789 | Invalid check digits trigger review |
| cnpj | LGPD | 14 digits with optional separators and a line break after punctuation | 11.222.333/0001-81 | AB.CDE.FGH/0001-81 | Numeric identifiers only, invalid checksums trigger review |
| iban | GDPR | Two uppercase letters, check digits and an alphanumeric body | GB82WEST12345698765432 | GB82 | No country-specific checksum validation |
| ip | GDPR | Dotted IPv4 octets or IPv6-like colon groups | 192.0.2.1 | 999.0.0.1 | IPv6 matching is heuristic |
| ssn | HIPAA | Nine digits with optional spaces or hyphens | 123-45-6789 | 123-456 | Does not verify issuance |
| prontuario | HIPAA | Medical record label followed by a 3–32 character value | MRN A42 | A42 | Label required, only the value is masked |
| personalizado | Manual | Fixed value or RE2 expression | DEMO-042 with `DEMO-[0-9]{3}` | DEMO-X | Each unit is scanned separately |

Fixed values are case-insensitive, including literal punctuation. Enter regex directly without enclosing slashes. RE2JS supports groups, classes, alternation and repetitions with linear-time matching for a fixed pattern. Regex is case-sensitive by default. Use `(?i)` for case-insensitive matching. Lookaround, backreferences, empty input and zero-width matches are rejected. A scan stops if more than 100,000 intervals are produced in one unit.

Word runs in the same paragraph are joined before matching. Cells remain independent. OCR preserves line breaks and separates distant columns. An aligned value below an isolated label can join it on the same logical line. For multi-column forms, the visual adapter passes offsets for RG, date of birth, academic registration and phone values aligned below their labels. With LGPD enabled, an explicit phone label resolves an ambiguous 11-digit number as `telefone` without a CPF checksum warning. Unlabeled 11-digit numbers retain the CPF check. Context is applied only to the selected profiles. A CNPJ split across lines retains its original offsets and both word boxes. Inline text in spreadsheets is scanned within each cell. For unquoted credential values, matching stops at whitespace.

Profile selection is additive. Without a profile, only user-provided rules run. Automatic CPF, CNPJ, SSN and phone detectors skip recognized boleto labels and common 44, 47 and 48 digit payment layouts. Custom rules remain independent. These patterns do not establish legal compliance or guarantee anonymization.
