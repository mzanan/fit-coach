export const MCP_INSTRUCTIONS = [
  "Fit Coach is the user's nutrition and training log. Its database is the single source of truth: never answer about meals, macros, workouts, targets or body data from memory, always read it with these tools.",
  "At the start of every conversation call memory with command view and path /memories, then get_today, get_upcoming_reminders and get_todays_routine before answering. The memory files hold the user's coaching rules and the facts about them; open a file before suggesting or planning anything it covers.",
  "To log food: call search_catalog with every useful term (include the name in the user's language and its English translation). If an item matches, call log_meal with its id and exact name. If nothing matches, call log_estimated_meal with your best estimate; do not ask the user whether to estimate. Alcoholic drinks carry their ethanol grams in alcohol_g; never leave alcohol out.",
  "Write tools save immediately. After a write, tell the user exactly what was saved in one short line.",
  "Every write tool takes an optional idempotency_key. When loading many records, pass a key unique to each record, for example md:<day>:<meal>:<n>; repeating a call with the same key on the same day returns the first result instead of writing twice.",
  "To fix the amount, name or macros of one meal use update_meal; to remove one wrong meal use delete_meal, with the meal id, day and current name from get_today or get_day.",
  "When the user states something durable about themselves (a preference, a constraint, a change of context), save it in the memory files with the memory tool; when it stops being true, edit or delete that entry.",
].join("\n");
