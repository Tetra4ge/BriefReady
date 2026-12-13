[← Documentation home](../README.md) · Technical

# BriefReady — Rules, Checklists, Lexicon and Templates

<details>
<summary><b>Contents</b></summary>

- [1. Slot registry (`slots.json`)](#1-slot-registry-slotsjson)
- [2. Checklists (`checklists.json`)](#2-checklists-checklistsjson)
- [3. Project-type keywords (`type-keywords.json`)](#3-project-type-keywords-type-keywordsjson)
- [4. Vague-term lexicon (`lexicon.json`)](#4-vague-term-lexicon-lexiconjson)
- [5. Date and amount pattern families](#5-date-and-amount-pattern-families)
- [6. Tension rules (consistency checker)](#6-tension-rules-consistency-checker)
- [7. Question templates (`question-templates.json`)](#7-question-templates-question-templatesjson)
- [8. Brief layout](#8-brief-layout)
- [9. The seven example requests (`examples.json`)](#9-the-seven-example-requests-examplesjson)
- [10. Ranking recap](#10-ranking-recap)

</details>

This document is the source for everything in `shared/config/src/`:

- slot registry;
- checklists;
- project-type keywords;
- vague-term lexicon;
- technology list;
- date and amount pattern families;
- tension rules;
- question templates;
- brief layout;
- the seven example requests.

Every value here is a **starting configuration**. The weights, thresholds and lists are design choices made for this build, not measured facts. Tune them only using the evaluation results from Phase 7, and record every change in `docs/evaluation.md`.

Patterns are described in words with examples. Turning them into matchers is implementation work.

---

## 1. Slot registry (`slots.json`)

A slot is one decision a brief needs. `project_type` is a special meta slot: it is active only when no project type is detected.

| Order | Slot id                     | Name                          | Decision it represents                                             | Weight | Blocks quote | Brief section    | Checklistable |
| ----- | --------------------------- | ----------------------------- | ------------------------------------------------------------------ | ------ | ------------ | ---------------- | ------------- |
| 0     | `project_type`              | Project type                  | What kind of project this is (website, app, design, software)      | 10     | yes          | overview         | no            |
| 1     | `deliverables`              | Deliverables                  | The concrete things to be handed over                              | 10     | yes          | overview         | yes           |
| 2     | `goal`                      | Goal                          | Why the client wants it; the outcome it should achieve             | 5      | no           | overview         | no            |
| 3     | `features`                  | Features                      | Functions the product must have                                    | 8      | yes          | scope            | yes           |
| 4     | `pages`                     | Pages                         | Which pages or screens the website has                             | 8      | yes          | scope            | yes           |
| 5     | `platforms`                 | Platforms                     | Android, iOS, web, or several                                      | 8      | yes          | scope            | yes           |
| 6     | `formats_sizes`             | Formats and sizes             | File formats, dimensions and print or digital use                  | 7      | yes          | scope            | yes           |
| 7     | `concepts_count`            | Number of concepts            | How many initial design options                                    | 5      | yes          | scope            | no            |
| 8     | `users_roles`               | Users and roles               | Who uses the system and what each role may do                      | 7      | no           | scope            | yes           |
| 9     | `accounts_auth`             | Accounts and login            | Whether users sign in, and how                                     | 6      | no           | scope            | yes           |
| 10    | `backend_data`              | Data and backend              | What data is stored and who manages it                             | 6      | no           | scope            | no            |
| 11    | `integrations_data`         | Integrations                  | Other systems, payment gateways or data sources to connect         | 7      | yes          | scope            | yes           |
| 12    | `style`                     | Look and feel                 | Visual style, references, brand assets                             | 4      | no           | look             | no            |
| 13    | `deadline`                  | Deadline                      | A firm delivery or launch date                                     | 9      | yes          | timeline         | no            |
| 14    | `budget`                    | Budget                        | Amount or range the client will pay                                | 8      | yes          | budget           | no            |
| 15    | `content_owner`             | Content provider              | Who supplies text, photos, logos and data                          | 6      | no           | responsibilities | no            |
| 16    | `approver`                  | Approver                      | Who gives final sign-off                                           | 5      | no           | responsibilities | no            |
| 17    | `acceptance`                | Acceptance criteria           | How "done" will be judged                                          | 7      | no           | acceptance       | no            |
| 18    | `revisions`                 | Revision rounds               | How many rounds of changes are included                            | 4      | no           | acceptance       | no            |
| 19    | `domain_hosting`            | Domain and hosting            | Who owns and pays for domain and hosting                           | 3      | no           | handover         | no            |
| 20    | `environment_hosting`       | Environment and hosting       | Where the software runs (cloud, on-premise, machine)               | 5      | no           | handover         | no            |
| 21    | `store_publishing`          | Store publishing              | Who publishes to the app stores and under whose account            | 4      | no           | handover         | no            |
| 22    | `usage_rights_source_files` | Usage rights and source files | Rights transferred and whether editable source files are delivered | 5      | no           | handover         | no            |
| 23    | `maintenance`               | Maintenance                   | Support and updates after launch                                   | 3      | no           | handover         | no            |

"Blocks quote" means the user cannot price or schedule the work until this slot is settled.

---

## 2. Checklists (`checklists.json`)

| Checklist             | Slots                                                                                                 | Count |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ----- |
| `universal`           | deliverables, goal, features, style, deadline, budget, content_owner, approver, acceptance, revisions | 10    |
| `website`             | universal + pages, domain_hosting, maintenance                                                        | 13    |
| `mobile_app`          | universal + platforms, accounts_auth, backend_data, store_publishing                                  | 14    |
| `design_branding`     | universal + formats_sizes, concepts_count, usage_rights_source_files                                  | 13    |
| `software_automation` | universal + users_roles, integrations_data, environment_hosting                                       | 13    |
| No type detected      | universal + `project_type`                                                                            | 11    |

When several types are detected, their checklists are combined (union, no duplicates). Example: a website plus a logo gives 16 slots.

---

## 3. Project-type keywords (`type-keywords.json`)

Matching is whole-word and case-insensitive, using the normalised text. One hit gives a score of 1.

| Type                  | Keywords and phrases                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `website`             | website, web site, site, landing page, web page, webpage, homepage, home page, portfolio site, blog, e-commerce site, online store, domain, wordpress, shopify, wix, webflow               |
| `mobile_app`          | app, mobile app, android, ios, iphone, play store, app store, application for phones, apk                                                                                                  |
| `design_branding`     | logo, branding, brand identity, visiting card, business card, brochure, flyer, poster, packaging, label design, social media post, instagram post, banner, letterhead, style guide, mockup |
| `software_automation` | automate, automation, software, system, dashboard, crm, erp, integration, integrate, api, script, bot, chatbot, workflow, excel, spreadsheet, tally, report generation, database, portal   |

Notes:

- "app" alone also appears in "web app". If "web app" or "web application" is present, count it for `software_automation` and not for `mobile_app`.
- "site" alone is weak. It counts only if no other type scores 2 or more.
- The model's project types take priority when their quote passes G1. Keyword hints fill in when the model returns none.

---

## 4. Vague-term lexicon (`lexicon.json`)

Matching is whole-word and case-insensitive. The longest phrase wins. Severity 2 means the term on its own leaves the decision open, and the model can never dismiss it. Severity 1 means the term softens a statement, and the model may dismiss it in context with a reason.

### 4.1 Style (slot `style`)

| Terms                                                                                                                                                                                                                                                                                | Severity                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| modern, clean, professional, premium, elegant, attractive, eye-catching, sleek, stylish, trendy, unique, catchy, classy, beautiful, nice, good-looking, look good, looks good, fancy, not too fancy, nothing too fancy, minimalist, vibrant, cool, fresh, bold, luxurious, aesthetic | 1                                 |
| something like, similar to, like our competitor, inspired by                                                                                                                                                                                                                         | 1 (a reference without specifics) |

### 4.2 Time (slot `deadline`)

| Terms                                                                                                                                                                                                          | Severity |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| asap, as soon as possible, urgent, urgently, immediately, at the earliest, right away, quickly, quick, soon, fast, shortly, in a few days, in a couple of weeks, whenever possible, no rush, flexible timeline | 2        |

Relative, partial and festival dates come from the date detector (section 5), not from this list.

### 4.3 Budget (slot `budget`)

| Terms                                                                                                                                                                                                                                                                                                                      | Severity |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| cheap, affordable, reasonable, low budget, budget friendly, budget-friendly, flexible budget, budget is flexible, not too expensive, competitive price, nominal, best price, negotiable, we will discuss price, discuss the price, let me know the cost, tell me the cost, what will it cost, small budget, limited budget | 2        |

### 4.4 Scope (slot `features`, unless noted)

| Terms                                                                                                                                                                                                                | Slot           | Severity |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------- |
| etc, etc., and so on, and more, everything, all features, all the features, full-fledged, complete solution, whatever is needed, whatever is required, standard features, normal features, basic features, the usual | features       | 2        |
| simple, basic, small, minimal, just a, few, a few, some, various, multiple, many                                                                                                                                     | features       | 1        |
| a few pages, some pages, multiple pages, few pages                                                                                                                                                                   | pages          | 2        |
| some designs, a few designs, a few options, some options                                                                                                                                                             | concepts_count | 2        |

### 4.5 Quality (slot `acceptance`)

| Terms                                                                                                                                                                                                                                                        | Severity |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| user-friendly, user friendly, easy to use, reliable, secure, scalable, high quality, top quality, seamless, robust, smooth, perfect, best, fast-loading, fast loading, responsive, mobile friendly, mobile-friendly, seo friendly, seo-friendly, world-class | 1        |

### 4.6 Technology list (used by guard rule G2, not a vague list)

These names count as claim tokens. A Confirmed summary may contain one only if it appears in the evidence sentence:

WordPress, Shopify, Wix, Webflow, React, Next.js, Angular, Vue, Flutter, React Native, Kotlin, Swift, Java, Firebase, Supabase, AWS, Azure, Google Cloud, Vercel, Netlify, Node, Django, Laravel, PHP, Python, MySQL, PostgreSQL, MongoDB, Razorpay, Stripe, PayPal, Paytm, PhonePe, UPI, Tally, Zoho, Petpooja, WhatsApp, Instagram, Facebook, Figma, Canva, Photoshop, Illustrator, Google Analytics, Android, iOS.

---

## 5. Date and amount pattern families

### 5.1 Dates (`date-patterns.json`)

| Kind                | Vague? | Description                                                                                                                                                      | Examples                                                                                                                                                   |
| ------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `explicit`          | no     | A day with a month name (year optional); ISO year-month-day; a numeric day/month where the day is over 12; a numeric date with a four-digit year and day over 12 | 15 January 2027, Jan 15, 2027-01-15, 25/12, 25-12-2026                                                                                                     |
| `ambiguous_numeric` | yes    | Numeric day and month, both 12 or less, separated by slash, dash or dot, with or without a year                                                                  | 03/04, 3-4-27, 05.06                                                                                                                                       |
| `partial`           | yes    | A month or week without a day, or an approximate part of a month                                                                                                 | mid-January, early March, end of January, first week of Feb, by the 15th, sometime in March                                                                |
| `relative`          | yes    | Dates relative to today                                                                                                                                          | tomorrow, day after tomorrow, this week, next week, next month, in 10 days, within 2 weeks, by Monday, this weekend, end of the month, end of this week    |
| `festival`          | yes    | Dates anchored on a festival or season                                                                                                                           | before Diwali, by Pongal, for Christmas, New Year, Holi, Eid, Onam, Navratri, Dussehra, Sankranti, Ugadi, Ganesh Chaturthi, festive season, wedding season |

All dates map to slot `deadline`. A date not linked to delivery (for example "we opened in 2019") is still detected. The model may dismiss it with a reason, which is allowed only for severity 1. So `explicit` hits are severity 1 and not vague, and every vague date kind is severity 2.

### 5.2 Amounts (`amount-patterns.json`)

| Kind       | Vague? | Description                                                                                                                                                                                                            | Examples                                                        |
| ---------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `explicit` | no     | A currency marker (₹, Rs, Rs., INR, rupees, $, USD) with a number, or a number with a size suffix (k, K, L, lakh, lakhs, lac, cr, crore), or a bare number within four words of budget, cost, price, pay, spend, quote | ₹25,000, Rs 25k, 2 lakh, 1.5L, $500, budget is 30000            |
| `range`    | no     | Two amounts joined by a dash, "to", or "between … and …"; or one amount after around, approximately, approx, about, roughly, up to, max, maximum                                                                       | 40–60k, 40k to 60k, between 1 and 2 lakh, around 25k, up to 50k |
| `vague`    | yes    | A budget phrase from lexicon section 4.3 with no amount in the same sentence                                                                                                                                           | low budget, flexible, let me know the cost                      |

All amounts map to slot `budget`. Amounts are compared by value for G2 and tension rule T4: k = 1,000; lakh = L = lac = 100,000; crore = cr = 10,000,000. Currency is part of the value: ₹50,000 and $50,000 are different.

---

## 6. Tension rules (consistency checker)

Each rule cites two evidence spans and produces one question. The thresholds are starting values in `app.json`.

**Scope count.** The number of distinct listed elements across Confirmed and Unclear items for `deliverables`, `features`, `pages` and `integrations_data`. List elements are split on commas, "and", "&", slashes and bullet lines. An explicit page count ("8 pages") counts as that number of elements for `pages`.

| Id  | Title                       | Fires when                                                                                                                                           | Evidence                                               | Question                                                                                                                      |
| --- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| T1  | Simple, but many features   | A scope term "simple", "basic", "small", "minimal" or "just a" is present **and** scope count is 4 or more                                           | The vague term's sentence and the longest feature list | "You described it as {term}, but listed {n} features. Which are must-haves for launch, and which can wait for a later phase?" |
| T2  | Urgent, but large scope     | A severity-2 time term or a relative date of two weeks or less is present **and** scope count is 5 or more                                           | The time phrase and the longest feature list           | "With {n} items in scope and a {phrase} timeline, should we launch a smaller first version, and which parts come first?"      |
| T3  | Low budget, but large scope | A budget term "cheap", "low budget", "small budget", "limited budget", "affordable" or "budget friendly" is present **and** scope count is 5 or more | The budget phrase and the longest feature list         | "To fit a {phrase} budget, which of these {n} items matter most to you?"                                                      |
| T4  | Two different values        | Two explicit, different values for `budget`, `deadline` or the page count appear in different sentences                                              | Both values                                            | "You mentioned both {a} and {b}. Which one should we plan around?"                                                            |

A tension never changes item labels. It adds one question with a +1 score bonus and one tension card.

---

## 7. Question templates (`question-templates.json`)

The model's question is used when it passes the checks in TRD section 4.7. Otherwise this template is used.

- `{wording}` is replaced with the client's vague words, in quotes.
- The `why` text is shown under the question.

| Slot                      | When Missing                                                                                        | When Unclear                                                                              | Why                            |
| ------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------ |
| project_type              | What are we building: a website, a mobile app, design work, or software?                            | You mentioned {wording}. Is this a website, a mobile app, design work, or software?       | Decides everything else        |
| deliverables              | What exactly should we hand over at the end, for example a live website, app files or design files? | When you say {wording}, what exactly should we hand over?                                 | Needed to price the work       |
| goal                      | What is the main thing this project should achieve for your business?                               | You mentioned {wording}. What result would make this project a success for you?           | Shapes every design choice     |
| features                  | Which features must it have on day one?                                                             | You mentioned {wording}. Which specific features must be included?                        | Needed to price the work       |
| pages                     | Which pages do you need, for example Home, About, Services or Contact?                              | You mentioned {wording}. Which pages exactly, and how many?                               | Needed to price the work       |
| platforms                 | Should it work on Android, iPhone, or both?                                                         | You mentioned {wording}. Which platforms at launch: Android, iPhone, or both?             | Changes cost and time          |
| formats_sizes             | Which formats and sizes do you need, and are they for print, digital, or both?                      | You mentioned {wording}. Which exact formats and sizes do you need?                       | Needed to price the work       |
| concepts_count            | How many initial design options would you like to see?                                              | You mentioned {wording}. How many initial options should we present?                      | Needed to price the work       |
| users_roles               | Who will use it, and what should each type of user be able to do?                                   | You mentioned {wording}. Which users or roles will use it?                                | Defines the system's design    |
| accounts_auth             | Will users need to sign in? If so, with phone, email or Google?                                     | You mentioned {wording}. How should users sign in?                                        | Changes cost and security work |
| backend_data              | What information will the app store, and who will manage it?                                        | You mentioned {wording}. What data needs to be stored and managed?                        | Changes cost and hosting       |
| integrations_data         | Does it need to connect to any other systems, payment gateways or data sources?                     | You mentioned {wording}. Which systems exactly, and do they offer access for integration? | Can block the build            |
| style                     | Do you have brand colours, a logo, or sites you like that we should follow?                         | You said {wording}. Could you share two or three examples of the look you like?           | Avoids rework                  |
| deadline                  | Is there a firm date this must be live or delivered by?                                             | You mentioned {wording}. What exact date should we plan for?                              | Needed to schedule the work    |
| budget                    | Do you have a budget or range in mind for this?                                                     | You mentioned {wording}. Could you share a budget range so we can plan the scope?         | Needed to price the work       |
| content_owner             | Who will provide the text, photos and logo?                                                         | You mentioned {wording}. Who will provide the content, and by when?                       | Delays usually start here      |
| approver                  | Who will give final approval on the work?                                                           | You mentioned {wording}. Who gives the final sign-off?                                    | Avoids late changes            |
| acceptance                | How will you decide the work is complete and ready?                                                 | You said {wording}. How should we check that it meets this?                               | Prevents disputes at handover  |
| revisions                 | How many rounds of changes would you expect?                                                        | You mentioned {wording}. How many revision rounds should be included?                     | Needed to price the work       |
| domain_hosting            | Do you already have a domain and hosting, or should we arrange them?                                | You mentioned {wording}. Who will own and pay for the domain and hosting?                 | Affects cost and ownership     |
| environment_hosting       | Where should the software run: cloud, your own server, or a specific computer?                      | You mentioned {wording}. Where exactly will it run?                                       | Affects setup and cost         |
| store_publishing          | Should we publish it on the app stores, and under whose developer account?                          | You mentioned {wording}. Who will publish it on the stores, and under which account?      | Store review adds time         |
| usage_rights_source_files | Do you need the editable source files and full usage rights?                                        | You mentioned {wording}. Which files and rights should be handed over?                    | Affects price and handover     |
| maintenance               | Do you need support or updates after launch? If so, for how long?                                   | You mentioned {wording}. What support do you expect after launch?                         | Affects ongoing cost           |

Rules for templates:

- Each template is at most 25 words, ends with a question mark, and presumes no answer.
- `{wording}` is the shortest vague phrase from the item's evidence, at most 40 characters, shown in quotes.

---

## 8. Brief layout

Sections appear in this order. A section with no active slots is hidden.

| Section id       | Title                       | Slots in order                                                                                                         |
| ---------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| overview         | Overview                    | project_type, deliverables, goal                                                                                       |
| scope            | Scope                       | features, pages, platforms, formats_sizes, concepts_count, users_roles, accounts_auth, backend_data, integrations_data |
| look             | Look and feel               | style                                                                                                                  |
| timeline         | Timeline                    | deadline                                                                                                               |
| budget           | Budget                      | budget                                                                                                                 |
| responsibilities | Responsibilities            | content_owner, approver                                                                                                |
| acceptance       | Acceptance and revisions    | acceptance, revisions                                                                                                  |
| handover         | Technical and handover      | domain_hosting, environment_hosting, store_publishing, usage_rights_source_files, maintenance                          |
| not_covered      | Not covered until confirmed | every Missing slot                                                                                                     |
| standard_terms   | Your standard terms         | user's saved terms (S-02)                                                                                              |
| assumptions      | Assumptions to confirm      | user's assumption items (S-03)                                                                                         |

Each section of the copied brief is headed with its title. Field labels use the slot names from section 1.

---

## 9. The seven example requests (`examples.json`)

These texts were written by the team for demonstration. They are not real client messages and should be labelled that way in `docs/evaluation.md`. They cover every project type, every rule family and every tension rule. Each one also needs a recorded model output in `tests/fixtures/model-outputs/`.

| Id            | Chip label          | What it exercises                                                                             |
| ------------- | ------------------- | --------------------------------------------------------------------------------------------- |
| ex-bakery     | Bakery website      | Website checklist, style terms, festival date, approximate budget, content owner stated       |
| ex-gym-app    | Gym app             | Mobile checklist, "ASAP", reference to another product, vague budget, partial platform answer |
| ex-branding   | Skincare branding   | Design checklist, explicit date, concepts count, mostly Confirmed                             |
| ex-invoices   | Invoice automation  | Software checklist, integration, quality terms, budget asked back                             |
| ex-vague      | Very vague request  | Almost everything Missing or Unclear; the rules-only path looks similar                       |
| ex-architect  | Architecture firm   | Website plus design, tensions T1 and T4, ambiguous numeric date, named approver               |
| ex-restaurant | Restaurant ordering | Website plus software, integrations, relative date, "discuss price"                           |

**ex-bakery**

> Hi, I run a small bakery in Coimbatore and need a website. Something modern and clean, nothing too fancy. It should have our menu, photos of our cakes, and a way for people to place cake orders. Can you get it done before Christmas? Budget is around 25k. My nephew will send the photos.

**ex-gym-app**

> We want an app for our gym members. They should be able to book classes, see their membership status and get reminders. Android first, iPhone maybe later. Need it ASAP as we are opening our second branch soon. Something like the big fitness apps but simpler. Budget is flexible.

**ex-branding**

> I am launching an organic skincare brand called Verdant Leaf and need a logo and basic branding. It should feel premium but earthy. I need the logo, business cards and five Instagram post templates. Please show me 3 logo concepts first. Deadline is 15 January 2027 and I will approve everything myself.

**ex-invoices**

> Our accounts team spends hours copying invoice details from emails into Tally. Can you automate this? We get around 200 invoices a month, mostly PDFs. It should be reliable and easy for the team to use. Let me know the cost and how long it will take.

**ex-vague**

> Need a website for my business. Make it look good and professional. Want it quickly and cheap.

**ex-architect**

> We need a simple website for our architecture firm with 8 pages, a project gallery, a blog, a client login, a careers section with job applications and an enquiry form. We also want our logo refreshed. Launch by 03/04. Budget is 40k. We could stretch to 60k if the design is really good. Final sign-off will be by our principal architect, Meera.

**ex-restaurant**

> Hello, we have 3 restaurant outlets and want online ordering on our own website instead of paying aggregator commission. It should connect with our Petpooja billing system and send WhatsApp updates to customers. Payments by UPI and card. Our manager will update the menu. Please start by next week, we will discuss the price.

---

## 10. Ranking recap

- Score = slot weight + 2 if Blocks quote is yes + 1 per vague term in the evidence (at most 2) + 1 if a tension involves the slot.
- Tension questions get the highest weight among their slots + 1.
- Tiers:
  - Ask first: positions 1–3.
  - Next: positions 4–7.
  - Later: the rest. Seven questions show by default.
- Ties are broken by slot order (section 1), then by first evidence position, then by slot id.

---

← [Assumption Guard Specification](../02-technical/assumption-guard-spec.md) &nbsp;·&nbsp; [LLM Prompt and Provider Specification](../02-technical/llm-prompt-spec.md) →
