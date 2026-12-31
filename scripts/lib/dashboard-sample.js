/** The same person with the same data for every test and picture of the dashboard. */
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NEWS = 'Write a newsletter about the new summer menu for our regular guests, with the opening hours and one offer.';
const MESSAGES = [NEWS, 'Explain the difference between a mutex and a semaphore', 'Plan a three day trip to Lisbon with two children', 'Rewrite this error message so that a customer understands it', 'Compare three ways to store sessions in a Next.js app', 'Draft a reply to a guest who waited 40 minutes for a table'];
const BETTER = (text) => `You are an experienced writer for a small business.\n\n${text}\n\nInclude:\n1. A subject line of at most 50 characters\n2. Three short paragraphs in a warm tone\n3. The opening hours, exactly as given\n\nLeave out prices that were not mentioned.`;

/** `upgrades`: how many are in the history, the newest an hour ago */
async function sample(cloud, userId = 'user_1', { upgrades = 24, projects = 2, prompts = 6 } = {}) {
  const ask = (sql, values) => cloud.db.query(sql, values);
  for (let n = 0; n < upgrades; n++) {
    const text = MESSAGES[n % MESSAGES.length];
    await ask(`insert into optimization_logs (id, user_id, site, strategy, tone, original_prompt, upgraded_prompt, score_before, score_after, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() - interval '1 hour' - $10::int * interval '9 hours')`,
      [id(1000 + n), userId, ['chatgpt', 'claude', 'gemini', 'dashboard'][n % 4], ['enhance', 'elaborate', 'concise', 'role'][n % 4], n % 3 ? 'Professional' : 'Casual', text, BETTER(text), 34 + (n * 7) % 25, 78 + (n * 5) % 20, n]);
    const mode = n % 3 ? 'quick' : 'advanced';
    await ask(`insert into credit_ledger (profile_clerk_id, delta, reason, created_at) values ($1,$2,$3, now() - interval '1 hour' - $4::int * interval '9 hours')`, [userId, mode === 'quick' ? -1 : -5, `${mode}_optimize`, n]);
  }
  const made = [];
  for (let n = 0; n < projects; n++) made.push((await ask('insert into projects (user_id, name) values ($1,$2) returning id', [userId, ['PromptPro', 'Harbor Studio', 'A project with a rather long name that does not fit'][n] ?? `Project ${n + 1}`])).rows[0].id);
  for (let n = 0; n < prompts; n++) await ask(`insert into snippets (id, user_id, title, content, type, created_at) values ($1,$2,$3,$4,$5, now() - $6::int * interval '1 day')`, [id(2000 + n), userId, ['Newsletter', 'Code review', 'Trip planner', 'Kind reply', 'Meeting notes', 'Product text'][n % 6], BETTER(MESSAGES[n % 6]), 'snippet', n]);
  const notes = [['Brand voice', 'Warm and short. Never use exclamation marks.', made[0]], ['Tech stack', 'Next.js 16, React 19, Supabase, Clerk.', made[0]], ['Opening hours', 'Tuesday to Sunday, 12:00 to 22:00.', made[1]], ['About me', 'I run a restaurant and a small software company.', null]];
  for (const [n, [title, content, project]] of notes.entries()) await ask('insert into snippets (id, user_id, title, content, type, project_id, created_at) values ($1,$2,$3,$4,$5,$6, now() - $7::int * interval \'2 days\')', [id(3000 + n), userId, title, content, 'context', project ?? null, n]);
  if (made[1]) {
    await ask(`insert into snippets (id, user_id, title, content, type, kind, project_id, created_at) values ($1,$2,'Rules',$3,'context','rules',$4, now() - interval '9 days')`, [id(3100), userId, '- No emojis\n- Never say “cheap”\n- At most 120 words\n- Sound like a friendly host', made[1]]);
    await ask(`insert into snippets (id, user_id, title, content, type, project_id, source_site, source_url, created_at) values ($1,$2,$3,$4,'context',$5,'web',$6, now() - interval '10 days')`, [id(3101), userId, 'Harbour festival', 'The harbour festival runs from 4 to 6 July. The quay is closed to cars on all three days.', made[1], 'https://example.com/festival']);
  }
  return { projects: made };
}
module.exports = { sample, id, NEWS, BETTER };
