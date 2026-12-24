# Life Planner

Your tasks, projects and weekly timetable in one place, planned around the time you are awake and free. Clawd, the built-in agent, can read and change the plan when you type or talk to it.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22 or later. On Windows, double-click **Start Life Planner**. Anywhere else, run this in the folder:

```
npm install
npm run dev
```

Open the address it prints. Until Supabase is connected there is no sign-in, and your plan is saved in that browser only.

## Connect Supabase (sign-in, and the same plan on every device)

1. Create a free project at [supabase.com](https://supabase.com).
2. In the project, open **SQL Editor**. Run each file in `supabase/migrations` once, in name order: `20261223090000_planner.sql`, `20261223120000_agent.sql`, `20261223150000_email.sql`, then `20261223160000_routine_changes.sql`.
3. Under **Authentication > Users**, add a user with your email and a password.
4. In the **Authentication** sign-in settings, turn off new sign-ups, so nobody else can make an account.
5. In the **Authentication** URL settings, add the address you open the site at, so emailed sign-in links work.
6. Copy `.env.example` to `.env`. Fill in the project URL and the publishable key from the project's API key settings.
7. Restart `npm run dev` and sign in. If you already added things in this browser, the app offers to copy them to your account.

The project URL and publishable key are safe to have in a public website: the database only shows people their own rows. Never put a Supabase secret key or your Groq key in `.env` or anywhere else in this folder.

## Connect the agent

1. Create an API key in the [Groq console](https://console.groq.com).
2. In Supabase, open **Edge Functions** and add a secret named `GROQ_API_KEY` with your key as its value. This is the only place the key goes.
3. Choose **Deploy a new function**, then **Via Editor**. Name it `agent`, replace the sample code with everything from `supabase/functions/agent/index.ts`, and deploy it. Leave JWT verification on.
4. Open **Clawd** in the app and say hello.

What you say to Clawd, and a summary of your plan, is sent to Groq to get an answer. Your speech is sent to Groq to be turned into text. Replies are read aloud by your own device. In a spoken chat, Clawd listens again after each reply until you stay quiet or press **End chat**.

Clawd remembers lasting things you tell it. They are listed under **You > Things to know about you**, where you can remove any of them, and they are sent to Groq with each message.

### Give Clawd a natural voice

1. Make a free account at [Deepgram](https://console.deepgram.com/signup) and create an API key there. New accounts get $200 of credit, with no card and no end date. That is about 4 million characters of speech.
2. In Supabase, open **Edge Functions** and add a secret named `DEEPGRAM_API_KEY` with the key as its value.
3. If you deployed the `agent` function before voices were added, replace its code with everything from `supabase/functions/agent/index.ts` and deploy it again.
4. In the app, choose a voice under **You > Clawd's voice**.

What Clawd says aloud is then sent to Deepgram, with a request not to train on it. If Deepgram can't be used, for example because the credit has run out, Clawd falls back to your device's own voice.

Groq's free plan limits how many requests you can make each day, separately for each model. When one model is used up, the agent moves to the next, and tells you how long to wait if all of them are busy.

## Connect email

1. In Supabase's **SQL Editor**, run `supabase/migrations/20261223150000_email.sql` if you haven't yet.
2. In **Edge Functions**, deploy a second function named `mail`, with everything from `supabase/functions/mail/index.ts`. Then turn **off** JWT verification in that function's settings. The Gmail scripts have no Supabase sign-in, so the function checks their private code itself.
3. In the app, open **You > Set up email** and follow the steps there. You paste one small script into Clawd's Gmail account and one into your own.

Clawd's script can only send email, and only to your address. The script in your account can only read. The sender, subject and first 800 characters of new inbox mail go to Groq to be summed up. Only the summary is kept, and it is deleted after 30 days. To stop either script, delete it at [script.google.com](https://script.google.com).

After Clawd reads your email in a chat, it asks before making any change, because email is written by other people and could try to trick it.

## Put it online

The site goes live on GitHub Pages each time the `main` branch changes. The repository needs:

- **Settings > Pages > Source** set to **GitHub Actions**.
- Two variables under **Settings > Secrets and variables > Actions > Variables**: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, with the same values as in `.env`.

Add the site's address in Supabase's **Authentication** URL settings too. Keep new sign-ups turned off there, because anyone with an account could use up your Groq limit.

### To-dos that plan themselves

Give a to-do a due date and a length, or tell Clawd both, and it gets the best free time before it is due. Long ones are split into sittings, and less urgent ones move aside when there is no other room. A time you choose yourself is never moved. This needs `supabase/migrations/20261224100000_planned_tasks.sql`, run once in Supabase's SQL Editor. The rules are in `src/lib/arrange.ts`.

Everything gets a colour that suits its name. Pick another one when you edit it, or ask Clawd. Picking one needs `supabase/migrations/20261224113000_colours.sql`.

What Clawd says it changed comes from what was really saved, not from the language model. The conversation is wiped after ten minutes without a message. Things Clawd has remembered about you stay.

## Changes to your routine

Tell Clawd, or use **Week > My routine is changing**, when your normal weeks don't hold: a holiday, other hours, exams. Everything goes back to normal after the last day. If you set up email before this was added, deploy the `mail` function again so the daily itinerary knows about these changes too.

## The Echo Show

`echo.html` is a second set of screens for an Echo Show 5: clock faces, "Hey Clawd", timers, music and a browser Clawd can use. Open it in an ordinary browser to try most of it. [echo-app/README.md](echo-app/README.md) has the app and the steps for the device. It needs the newest `agent` function, for web searches and the camera.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the site on your computer |
| `npm test` | Checks the scheduling, the agent and the database rules |
| `npm run build:mail` | Rebuilds the `mail` function after a change in `supabase/mail` |
| `npm run build` | Makes the finished site in `dist` |

## Credits

Clawd animations are from [MyClawd](https://codechrisb.github.io/MyClawd/), a fan project by CodeChrisB. Its site offers the GIFs free for fun and non-commercial projects. It is not affiliated with Anthropic. The ones in `public/clawd/my-*` were drawn for this app by `scripts/draw-clawd.py`, following MyClawd's guide: the umbrella, snowman, bed, kite and so on. To change them, edit the script and run it with Python and Pillow.
