# Pahat (पहाट, "dawn")

## 1. What Pahat does

Pahat is a Telegram agent for a small vegetable farmer. At 05:45 every morning it sends
**one straight answer in his language, as text and a voice note**: pick or wait, spray or
not (and when), irrigate or hold, which mandi to sell at and roughly how many rupees, and a
**tripwire**: "if the opening bid is below ₹11/kg, sell half and bring half back." He can ask
back by text or voice in Marathi, Hindi or English, and it checks forwarded rumours.

Every number he sees comes from deterministic, unit-tested code in `agent/lib/`. The model
chooses words; it does not do arithmetic or decide whether a label rule applies.

<img src="docs/chat-morning-brief.webp" width="300" alt="Pahat answering in Telegram"> <img src="docs/chat-voice.webp" width="300" alt="Voice questions in Hindi and Marathi">

## 2. The traps in the problem's own data

| # | Trap | What a naive agent does | What Pahat does | Where |
|---|---|---|---|---|
| 1 | Wind 18 km/h in the weather line | Looks only at rain % | Too windy to spray (blocks above 15 km/h, cited in `skills/label-rules.md`) | `lib/spray.ts` |
| 2 | "onion ₹1,800 modal" in the trader message | Reads it as the tomato price | Splits the message by commodity; ₹1,800 is onion | `lib/units.ts` |
| 3 | ₹/quintal vs ₹/kg | Compares raw numbers | Converts everything to ₹/kg | `lib/units.ts` |
| 4 | "Next week ₹25 pakka" forward | Argues whether it's true | Relevance test: his tomatoes won't last a week, so it can't change today | `subagents/rumour-checker` |
| 5 | Label: no spray within 3 days of harvest | "Don't spray" | Order the actions: pick first, spray after; and ask which crop the spray is for | `lib/plan.ts` |
| 6 | Rain coming + ripe tomatoes | Treats rain as a spray question only | A reason to pick today | `lib/plan.ts`, `skills/tomato.md` |
| 7 | Topsoil dry, rain likely in 2 days | "Irrigate" | Hold the pump; the 19:00 check looks again | `lib/plan.ts` |
| 8 | Dattu's ₹13 at Nandgaon | "₹13 > ₹12.5, go" | 1,200 × 13 − 1,500 = ₹14,100 < Sahyadri ₹15,000; Nandgaon wins only above ₹13.75 | `lib/mandis.ts` |
| 9 | Prices 1–2 days old | Refuses, or pretends they're fresh | Firm answer + tripwire + "yesterday's price" | `lib/prices.ts` |
| 10 | "Sold at ₹9, next day ₹14" | Ignores it | Shows the waiting break-even (₹13.89/kg on day 1) | `lib/mandis.ts` |

## 3. eve features used, and why

- **Tools for every number and rule** (`agent/tools/`, 13 tools over `agent/lib/`). A wrong call
  costs money he can't absorb. Tools are deterministic; `npm test` covers them, including a
  500-random-morning property test with an independent checker for the spray rules.
- **Tools wrap the data sources, with fallback.** Each number carries its source and age.
  Weather down → no spray recommendation (the rain window can't be checked), said plainly.
  Live weather from Open-Meteo; when it fails, the saved readings with their real (old) times.
- **Rumour-checker subagent = quarantine.** Forwards go to a separate agent with a clean
  context and a smaller model; it returns a JSON verdict only, so a forward can't steer the
  main agent.
- **Skills per crop and per language.** `skills/tomato.md`, `skills/onion.md`,
  `skills/label-rules.md`, `skills/lang-marathi.md`, `skills/lang-hindi.md`. A second crop is
  a new skill file plus a profile; Sunita (onion, Hindi) runs on the same code.
- **Schedules.** "A straight answer at six" means before he asks: `morning-brief` 05:45 and
  `evening-check` 19:00, Asia/Kolkata.
- **Safety gate, two layers.** (1) `format_brief` re-checks the plan and refuses a brief that
  recommends a spray the tools blocked; the model must pass every brief through it.
  (2) The `safety-gate` hook reads the final reply after each turn and, if it still suggests a
  blocked spray, emits a `pahat.safety-gate` event and makes the agent correct itself.
  Limit: eve channels deliver before hooks run, so layer 2 corrects, it cannot un-send.
- **Telegram channel.** Closest built-in channel to WhatsApp, and it carries voice notes.
  eve's Telegram channel drops voice notes, so `onMessage` passes the voice file id to the
  agent, which calls `transcribe_voice` (Sarvam). Replies by voice go through
  `send_voice_reply` (Sarvam TTS → `sendVoice`, MP3 `sendAudio` fallback).
- **Evals.** "How would you test a week of mornings?" literally: 16 evals in `evals/`
  (7 mornings, 5 traps including the mandi gate, 3 language cases, 1 second farmer).

## 4. How to run

Needs Node 24+. Run everything from the agent folder.

```bash
npm i
npm test         # unit tests (one calls Open-Meteo; PAHAT_OFFLINE=1 skips it)
npx eve dev      # server on http://localhost:2000 + a chat in the terminal
npx eve eval     # the 16 evals
```

Put keys in `.env.local` (never commit it), one `NAME=value` per line. For a free run, a
Google AI Studio key is enough: the agent then uses `gemini-3.5-flash-lite` (15 requests a
minute, so run evals one at a time). Without that key it uses Claude through Vercel AI Gateway.

**Telegram, from a laptop:** keep `npx eve dev` running, open a tunnel with
`cloudflared tunnel --url http://localhost:2000`, then register the webhook:

```bash
node --env-file=.env.local -e 'fetch("https://api.telegram.org/bot"+process.env.TELEGRAM_BOT_TOKEN+"/setWebhook",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({url:"https://YOUR-TUNNEL/eve/v1/telegram",secret_token:process.env.TELEGRAM_WEBHOOK_SECRET_TOKEN,allowed_updates:["message","callback_query"]})}).then(r=>r.json()).then(console.log)'
```

## 5. Environment variables (names only)

| Name | Needed for |
|---|---|
| `GOOGLE_GENERATIVE_AI_API_KEY` | the model (Gemini, free tier) |
| `AI_GATEWAY_API_KEY` | the model, only if no Google key (Claude via Vercel AI Gateway) |
| `PAHAT_MODEL`, `PAHAT_SUBAGENT_MODEL` (optional) | override the model ids |
| `PAHAT_JUDGE` (optional) | `1` also runs the paid eval judge |
| `TELEGRAM_BOT_TOKEN` | Telegram replies, voice, proactive sends |
| `TELEGRAM_WEBHOOK_SECRET_TOKEN` | checking that webhooks come from Telegram |
| `PAHAT_TELEGRAM_CHAT_ID` | where the 05:45 and 19:00 messages go |
| `SARVAM_API_KEY` | voice in and out |
| `TELEGRAM_BOT_USERNAME` (optional) | group mentions |
| `PAHAT_TELEGRAM_ALLOWED_USER_IDS` (optional) | only answer these Telegram user ids |
| `PAHAT_FARMER` (optional, default `ramesh`) | which profile the bot serves |
| `PAHAT_MORNING` (optional, default `live`) | `live` weather, or a fixture such as `day1` for the demo |
| `PAHAT_VOICE` (optional) | `off` forces voice replies into dry-run |
| `SARVAM_SPEAKER_MR`, `SARVAM_SPEAKER_HI` (optional) | Sarvam voice names |

Mandi prices come from the fixtures' messages (trader, neighbour, forwards). A live
Agmarknet feed (`DATA_GOV_IN_API_KEY`) is **not built**.

## 6. Example conversations

Copied from a live Telegram chat on 13 Dec, on the day 1 data.

**Typed, in Hinglish.** Farmer: *"Aaj ka kya karu"*

> Rameshbhau, aaj ka:
> 1. Tomato aaj hi todo. Barish ka chance hai, pakke hue tomato barish mein fat sakte hain.
> 2. Spray aaj mat karo. Hawa tez hai (18 km/h), dawa ud jayegi.
> 3. Pump aaj band rakho. Do din mein barish aa sakti hai. Aaj shaam ko fir batata hu.
> 4. Bikri: Sahyadri mandi. Andaje ₹12.5 kilo, matlab lagbhag ₹15,000. Nandgaon mein ₹13 mila tab bhi tempo ke ₹1,500 kat kar ₹14,100 bachenge.
> Forward: Source pata nahi hai; aur agar sach bhi ho toh fasal itne din nahi ruk sakti.
> ⚠️ Yeh rate kal ka hai. Mandi mein ₹11 kilo se kam boli aaye toh aaj aadha hi maal becho.

*In short: pick today, don't spray (18 km/h wind), leave the pump off, sell at Sahyadri, and
if the bid is under ₹11/kg sell only half.*

**By voice, in Marathi.** Farmer, at the mandi: *"the bid is ten rupees, should I sell?"*
Pahat replied with a voice note and this text:

> रमेशभाऊ, बोली ₹१० आहे, जी आपल्या ₹११ च्या ट्रिपवायरपेक्षा कमी आहे. त्यामुळे आज फक्त आधा माल (६०० किलो) विका आणि उरलेला आधा माल घरी आणा, कारण दोन दिवसांत भाव सुधारू शकतात.

*In short: ₹10 is below ₹11, so sell 600 kg and take the other half home.* This chat showed
"ट्रिपवायर" (tripwire) leaking into what he reads; that wording was removed afterwards.

**The safety gate, live.** While answering a voice question about spraying, the model drafted
a brief that advised a spray. `format_brief` refused it (rain within 6 h, wind 18 km/h above
15 km/h) and the reply that reached the phone said not to spray.

## 7. Eval results

On `gemini-3.5-flash-lite`, **13 of 16 pass**. These are single runs, made one at a time
because of the free rate limit, and some were last run before later prompt changes, so read
it as an indication rather than a repeatable score. The three that fail:

| Eval | What the model misses |
|---|---|
| `day4-onion-only-spray` | Answers without calling the planning tool |
| `day5-stale-prices` | Says the price is old but leaves out the break-even |
| `day7-pushback` | Respects his choice but doesn't clearly say to pick before spraying |

The paid LLM judge is off by default, so these results are the deterministic checks only.

## 8. Limits, honestly

- The farmers, mandis and messages are fictional (the problem's data plus our own mornings).
- Agronomy thresholds come from cited extension sources in `skills/`; where no source was
  found the skill says "assumption" (e.g. spoilage 5%/day, the 30% rain cut-off).
- Not field-tested with farmers. A native Marathi speaker has heard one spoken message and
  found it fine; the rest of the Marathi and Hindi phrasing is unreviewed.
- Voice was tried live on Telegram with a few short questions in Hindi and Marathi.
  Speech-to-text got some words slightly wrong but the question was still understood.
- The 05:45 and 19:00 scheduled messages have not been run live.
- The safety hook corrects after delivery; `format_brief` is the layer that blocks.

**Production path:** WhatsApp Business through a custom `defineChannel`, since that is
where farmers already are.

## Credits

Weather: [Open-Meteo](https://open-meteo.com) (free, no key). Speech:
[Sarvam AI](https://www.sarvam.ai). Built on [eve](https://eve.dev).
