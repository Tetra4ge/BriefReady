# Labelling guide

For the two people who label the evaluation set. Label **independently**: do not look at each other's files, and do not run the request through BriefReady first.

## 1. Collect the requests

- At least 30: 10 for `dev` (used while tuning) and 20 or more for `heldout` (used only for published numbers).
- `collected`: a real request, used only with the sender's permission. Replace names, phone numbers, emails, company names and addresses with neutral placeholders.
- `written_hard_case`: written by the team.
- Never copy postings from freelance sites or forums. Do not reuse the seven example requests in the app.
- Cover: all four project types (5 or more each), one sentence to several paragraphs, 5 or more explicit dates and 5 vague ones, 5 or more explicit amounts and 5 vague budgets, 2 injection attempts, 2 contradictions, 2 in casual Indian English.

Put each request in `eval/dataset/requests/<id>.txt` and list it in `eval/dataset/manifest.json`:

```json
[
  {
    "id": "r01",
    "file": "eval/dataset/requests/r01.txt",
    "split": "dev",
    "source": "collected",
    "projectTypes": ["website"]
  }
]
```

## 2. The three labels

- **confirmed**: the client clearly stated it, and someone could act on it without asking.
- **unclear**: the client mentioned it, but it is vague, approximate, conflicting or depends on an unstated choice.
- **missing**: the client did not mention it at all.

When unsure between confirmed and unclear, choose unclear.

## 3. Which slots to label

Start with the Universal list, add the list for each project type in the request, then add any other slot the client actually mentions. If no project type is clear, add `project_type`.

| List                    | Slots                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Universal               | `deliverables`, `goal`, `features`, `style`, `deadline`, `budget`, `content_owner`, `approver`, `acceptance`, `revisions` |
| Website                 | `pages`, `domain_hosting`, `maintenance`                                                                                  |
| Mobile app              | `platforms`, `accounts_auth`, `backend_data`, `store_publishing`                                                          |
| Design and branding     | `formats_sizes`, `concepts_count`, `usage_rights_source_files`                                                            |
| Software and automation | `users_roles`, `integrations_data`, `environment_hosting`                                                                 |

| Slot                        | Name                          | What it decides                                                    |
| --------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| `project_type`              | Project type                  | What kind of project this is (website, app, design, software)      |
| `deliverables`              | Deliverables                  | The concrete things to be handed over                              |
| `goal`                      | Goal                          | Why the client wants it; the outcome it should achieve             |
| `features`                  | Features                      | Functions the product must have                                    |
| `pages`                     | Pages                         | Which pages or screens the website has                             |
| `platforms`                 | Platforms                     | Android, iOS, web, or several                                      |
| `formats_sizes`             | Formats and sizes             | File formats, dimensions and print or digital use                  |
| `concepts_count`            | Number of concepts            | How many initial design options                                    |
| `users_roles`               | Users and roles               | Who uses the system and what each role may do                      |
| `accounts_auth`             | Accounts and login            | Whether users sign in, and how                                     |
| `backend_data`              | Data and backend              | What data is stored and who manages it                             |
| `integrations_data`         | Integrations                  | Other systems, payment gateways or data sources to connect         |
| `style`                     | Look and feel                 | Visual style, references, brand assets                             |
| `deadline`                  | Deadline                      | A firm delivery or launch date                                     |
| `budget`                    | Budget                        | Amount or range the client will pay                                |
| `content_owner`             | Content provider              | Who supplies text, photos, logos and data                          |
| `approver`                  | Approver                      | Who gives final sign-off                                           |
| `acceptance`                | Acceptance criteria           | How "done" will be judged                                          |
| `revisions`                 | Revision rounds               | How many rounds of changes are included                            |
| `domain_hosting`            | Domain and hosting            | Who owns and pays for domain and hosting                           |
| `environment_hosting`       | Environment and hosting       | Where the software runs (cloud, on-premise, machine)               |
| `store_publishing`          | Store publishing              | Who publishes to the app stores and under whose account            |
| `usage_rights_source_files` | Usage rights and source files | Rights transferred and whether editable source files are delivered |
| `maintenance`               | Maintenance                   | Support and updates after launch                                   |

## 4. Vague terms

A vague term is the word or phrase **the client used** that leaves a decision open ("modern", "ASAP", "not too expensive"), whether or not the app knows it. Copy it exactly as written. List each once.

## 5. Worked examples

| Request says                  | Label                           | Vague terms     |
| ----------------------------- | ------------------------------- | --------------- |
| "Deliver by 15 January 2027." | `deadline`: confirmed           | none            |
| "We need it before Diwali."   | `deadline`: unclear             | "before Diwali" |
| "Budget is around 25k."       | `budget`: unclear (approximate) | "around 25k"    |
| "It should look premium."     | `style`: unclear                | "premium"       |
| Nothing about who approves    | `approver`: missing             | none            |

## 6. Files

Each labeller writes `eval/dataset/labels/<initials>/<id>.json`:

```json
{
  "requestId": "r01",
  "slots": { "deadline": "unclear" },
  "vagueTerms": ["before Diwali"],
  "labelledBy": ["AB"],
  "agreed": false
}
```

Then compare, discuss every difference, and write the agreed answer to `eval/dataset/labels/gold/<id>.json` with both initials and `"agreed": true`. Commit the gold labels **before** the first held-out run, and do not change them after seeing system output unless a label was plainly wrong (note any such change in `docs/evaluation.md`).

## 7. Run

```bash
EVAL_SPLIT=dev npm run eval   # while tuning
npm run eval                  # held-out, once, for the published numbers
```

The first run writes `eval/reviews/sheet-<split>.csv`. Two reviewers fill `reviewer1` and `reviewer2` with `supported` or `unsupported`, reading only the request; a field counts as supported only if both say so. Run again to include that metric.
