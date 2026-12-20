# HerdBook — offline livestock register for cattle, sheep and goats

Count your animals by ear tag in the veld with no signal, record vaccinations against the
Namibian programme, and print vaccination certificates and stock registers when you sell.
Everything is saved on the phone first; when you're back online it syncs to the cloud and
merges with your other devices.

## What it does

| | |
|---|---|
| **Counting** | Start a count, choose the camp, then type **part** of each ear tag: `912.48` (or `91248`) finds **9125648** and asks "✓ Yes, tick". Enter = tick. Unknown tag → add it on the spot. Animals without tags (young lambs/calves) are counted with +/− buttons. |
| **Recheck** | When you finish, HerdBook compares with the previous count: *seen last time but not today*, *not seen at the last 2 counts*, *found again*, *new animals*, totals per type (bull, ox, cow, heifer, calves; ram, hamel, ewe, lambs; buck, kapater, doe, kids). |
| **Digital footprint** | Every tick is saved with date, time, place (and GPS if you want). Each animal has a full history: every count it was seen at, every vaccination, bought/sold/died. |
| **Vaccinations** | Namibian programme built in (see below). "Start vaccinating" works like counting: each tick records the vaccines, product and batch number. HerdBook works out who is due, overdue, too young, or done. |
| **Reports (print / PDF)** | Vaccination certificate for selling (chosen tags, all animals, or animals sold in a period), vaccination schedule, herd register, stock register (reg. 33), count reports, CSV for Excel. |
| **Check herd** | Duplicate tags (e.g. same animal added on two phones while offline) with one-tap merge, animals missing between counts, calves that should now be heifers/oxen, compulsory vaccines overdue. |
| **Offline + sync** | Works with no signal after the first open. Syncs automatically when online (newest edit wins; two people ticking the same animal count it once). Backup file download/restore. |

## Namibian vaccination programme (built in)

**Compulsory by law — Animal Health Regulations 2018 (Government Gazette 6803, GN 358):**
- **Anthrax** — all cattle older than 3 months, once every 12 months (reg. 71). Usually March–April.
- **Brucellosis** — heifers (S19 or RB51, via a veterinarian; normally 4–8 months, once) (reg. 77).
- **CBPP (lung sickness)** and **FMD** — north of the Veterinary Cordon Fence, done by DVS (off by default; switch on if you are in those areas).

**Recommended:** botulism (lamsiekte), black quarter (sponsiekte), lumpy skin disease, Rift Valley fever
for cattle; pulpy kidney, pasteurella, botulism, bluetongue (sheep), RVF and Rev 1 brucellosis (goats)
for small stock. Optional ones (pasteurella for cattle, three-day stiffsickness, anthrax for small stock,
enzootic abortion) can be switched on in **Vaccines → Programme settings**, and you can add your own.

This is a record-keeping tool, not veterinary advice: always follow the product label and your state
veterinarian. Sources are listed in the app (Vaccines → Programme settings → Sources).

## Set up cloud sync (one time, ~10 minutes, free)

1. Go to **supabase.com** → sign up → **New project**. Give it a name (e.g. *herdbook*), set a database
   password (keep it safe), pick the region closest to you.
2. In the project: **SQL Editor** → **New query** → paste everything from [`supabase/schema.sql`](supabase/schema.sql) → **Run**.
3. **Authentication → Sign In / Providers → Email**: turn **Confirm email** off (so your farm account works
   immediately), or leave it on and click the link in the email Supabase sends.
4. **Project Settings → API keys / Data API**: copy the **Project URL** and the **publishable (anon) key**.
5. Either paste both into `config.js` before publishing (then every device is pre-set), or in the app
   open **Settings → Cloud sync**, paste them, tap **Create farm account** once, and on your other
   devices tap **Sign in** with the same email and password.

> Supabase pauses free projects after about a week without any activity. Your records are safe on
> your devices; if sync says it can't connect, open supabase.com and press **Restore project**.

## Put it on your iPhone, iPad and Mac

The app has to be served from an https address once (GitHub Pages is free):
1. Publish this folder (e.g. GitHub Pages, Netlify or Cloudflare Pages).
2. **iPhone/iPad:** open the address in **Safari** → **Share** → **Add to Home Screen**.
   **Mac:** Safari → **File → Add to Dock**.
3. Open it once with internet. After that it opens and works with no signal.

## For developers

No build step, no dependencies — plain ES modules.

```bash
node tools/serve.mjs        # http://localhost:4173
node --test tests/*.test.mjs  # tag matching, vaccine due dates, sync merge rules
node tools/make-icons.mjs   # regenerate icons
```

- `js/tags.js` — partial ear-tag matching · `js/vaccines.js` — programme + due-date logic
- `js/store.js`/`js/db.js` — IndexedDB store · `js/sync.js` — Supabase REST sync · `js/merge.js` — conflict rules
- `js/analysis.js` — count reconciliation, herd checks, stock register · `js/views/*` — screens
- `sw.js` — offline cache (bump `VERSION` when adding files)
