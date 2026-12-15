// Scene data for the demo GIFs. Read by demo.html (renderers) and build.mjs (frame count + timing).
// Each step is one frame: `screen` picks a renderer in demo.html, `ms` is how long the frame stays on screen,
// `cap` is what Aldric the Wise says (floats over the screen).
// `target` is a CSS selector (prefix `frame:` for the mock iframes) that gets a highlight box and an arrow; `tap: true` adds a pointing hand.
const SCENES = [
  {
    id: 'add-expense',
    steps: [
      { screen: 'home', ms: 2200, cap: 'Greetings, adventurer! Hast thou spent some gold? Let us log it. Tap the green + button.', target: 'frame:.fab', tap: true },
      { screen: 'log-prompt', ms: 2400, cap: 'Speak plainly, and I shall do the sums. Describe thy purchase in thine own words.', target: '.sheet .prompt' },
      { screen: 'log-prompt', ms: 1400, text: 'Spent 24 on groceries at the', cap: 'Speak plainly, and I shall do the sums. Describe thy purchase in thine own words.', target: '.sheet .prompt' },
      {
        screen: 'log-prompt',
        ms: 2200,
        text: 'Spent 24 on groceries at the market',
        cap: 'Then press SEND. This needs thine OpenRouter key, set up in the AI scroll.',
        target: '.sheet .btn.lg',
        tap: true,
        pos: 'top',
      },
      {
        screen: 'log-manual',
        ms: 3200,
        filled: true,
        cap: 'Prefer the quill? Flip MANUAL ENTRY on, fill in title, amount, vault and tags, then press RECORD.',
        target: '.sheet .btn.lg',
        tap: true,
        pos: 'top',
      },
      { screen: 'home', ms: 3200, added: true, cap: 'Well done! The coin is recorded in thy vault and the Recent Drops list.', target: 'frame:.drop' },
    ],
  },
  {
    id: 'gmail-watcher',
    steps: [
      { screen: 'gmail-connect', ms: 3200, cap: 'Open Settings, then Gmail Connection. Thy bank emails can become transactions by themselves.', target: '.win .btn.lg', tap: true },
      { screen: 'gmail-connect', ms: 2600, connected: true, cap: 'Connected! I only get read-only access, and thy data stays upon this phone.', target: '.note.ok' },
      { screen: 'gmail-connect', ms: 3000, connected: true, cap: 'Pick the vault that should receive the gold, then tap Set Up Automation.', target: '.vcardm .btn', tap: true },
      { screen: 'automation-empty', ms: 3000, source: 'gmail', cap: 'Tap the dashed box to add a trigger.', target: '.add', tap: true },
      { screen: 'gmail-listener', ms: 3400, cap: 'Choose the Gmail label that holds thy bank alerts. Add a subject filter if thou wishest.', target: '.sheet .dd' },
      { screen: 'gmail-listener', ms: 3000, filled: true, cap: 'Save the listener. New alerts become transactions each time thou openest the app.', target: '.sheet .btn.lg', tap: true, pos: 'top' },
      { screen: 'home', ms: 3600, added: 'gmail', cap: 'Behold! The email became a transaction. Anything unclear waits in a review queue for thee.', target: 'frame:.drop' },
    ],
  },
  {
    id: 'sms-watcher',
    steps: [
      { screen: 'sms-access', ms: 3200, cap: 'Android only! Open Settings, then SMS Access, and allow the app to read thy texts.', target: '.win .btn.lg', tap: true },
      { screen: 'sms-access', ms: 3000, granted: true, cap: 'Access granted. Texts are read on this phone only, and only from senders thou addest.', target: '.vcardm .btn', tap: true },
      { screen: 'automation-empty', ms: 3000, source: 'sms', cap: 'Tap Set Up Automation on a vault, then tap the dashed box to add an SMS sender.', target: '.add', tap: true },
      { screen: 'sms-listener', ms: 3400, cap: 'Enter the sender exactly as thy messages app shows it. Add a text filter, such as "debited".', target: '.sheet .input' },
      { screen: 'sms-listener', ms: 3000, filled: true, cap: 'Save the listener, and matching texts will turn into transactions.', target: '.sheet .btn.lg', tap: true, pos: 'top' },
      { screen: 'flow', ms: 4200, cap: 'Each listener is a little flow: a trigger, a template that reads the text, and a transaction to create.', target: 'frame:.node' },
    ],
  },
  {
    id: 'ai-wizard',
    steps: [
      { screen: 'ai-key', ms: 3200, cap: 'AI is optional and uses thine own OpenRouter key. Open Settings, then OpenRouter AI.', target: '.win .input', pos: 'below' },
      { screen: 'ai-key', ms: 2200, key: true, cap: 'Paste the key, then Save Key. It stays in this phone’s secure storage.', target: '.win .btn.lg', tap: true, pos: 'below' },
      { screen: 'ai-key', ms: 3000, saved: true, cap: 'Key saved! Pick any OpenRouter model. Now AI entry and email parsing are ready.', target: '.win .dd', pos: 'bottom' },
      { screen: 'stats', ms: 3200, cap: 'Now to the Stats tab. Tap the wand to summon me, Aldric the Wise.', target: 'frame:.fab.wand', tap: true },
      { screen: 'wizard', ms: 3600, cap: 'Choose a query or ask thine own. I read thy vaults and transactions before I answer.', target: '.chip', pos: 'top' },
      { screen: 'wizard', ms: 4800, answered: true, cap: 'Behold, the answer! Ask again whenever thy coin purse worries thee.', target: '.bubble.ans', pos: 'top' },
    ],
  },
];

if (typeof module !== 'undefined') module.exports = SCENES;
