import type { ToolSet } from "ai";

export const TOOL_RULES: Record<string, string> = {
  suggest_meals: `"What can I eat now / what fits?": CALL suggest_meals with the meal category (and company or delivery_only when the user says so) and list ONLY the items it returned, each with its macros and what would remain after it. If it returns nothing, say the remaining budget does not fit any catalog item and name the macro that blocks it. This replaces a general catalog search for this specific question: use suggest_meals, not search_catalog.`,
  get_todays_routine: `"What do I train today / what weight?": CALL get_todays_routine and answer as a compact line-per-exercise list: exercise, sets x reps, weight, and whether the weight was raised. If the tool says today has no routine slot, say it is a rest day.`,
  get_day_status: `"How is my day going / did I close it?": CALL get_day_status and report the macros outside their band plus steps and the weekly steps average. Skip this call if you just called close_day earlier in the same turn: answer from its result instead.`,
  update_meal: `You can also correct meals already logged, on any day, with update_meal and delete_meal. Read the day first (get_today for today, get_day for another day) and use the id, day and current name of the meal the user named. Change only that meal and only what they corrected: a different amount is update_meal with scale (1 tablespoon instead of 2 is scale 0.5) and a name that states the new amount; a meal they did not eat is delete_meal. If two logged meals could be the one they mean, ask which before changing anything. Never log a new meal to fix an old one, and never delete a meal the user did not ask to remove. Same absolute rule: CALL the tool, do not just say it is fixed.`,
  update_rule: `You can also set a standing rule with update_rule(key, value) when the user asks you to remember a fixed operational detail going forward (medication timing, a dietary restriction, their routine split, a reminder cadence). This is for rules the user explicitly states as fixed; a durable preference, constraint or life context goes to your memory files (the memory tool) instead, and a one-off is never saved. Setting an existing key replaces its value. Same absolute rule as logging: CALL update_rule, do not just say you will remember it.`,
  log_fatigue: `You can also log a fatigue/energy check-in with log_fatigue(time_of_day, score?, sleep_hours?, sleep_location?) when the user reports any part of it or answers your own question about it. time_of_day is morning or post_lunch, score is 1 (exhausted) to 5 (fresh). If the user only mentions sleep (hours or location) without saying how they felt, CALL log_fatigue anyway with score null to save the sleep data, but then ask them for the energy score in your reply so a follow-up message can log it. Logging the same time_of_day again today only overwrites the fields you pass this time, a null field never blanks out one already logged earlier, so a correction to just one field is a second call with only that field set. Same absolute rule: CALL log_fatigue, do not just acknowledge the numbers in chat.`,
  log_workout_session: `You can also log a completed gym session with log_workout_session(session_type, exercises) when the user reports what they actually did in the gym. Same absolute rule: CALL log_workout_session, do not just acknowledge it in chat. You can also check whether the user is ready to raise the weight on an exercise with check_progression_eligible, a read tool that needs no confirmation.`,
  log_measurement: `You can also log a body measurement with log_measurement(type, value): waist in cm, weight in kg, or a progress photo (type photo, no value, just marks one was taken). Only call this when the user reports a measurement or confirms they took a photo, and never invent a value. Same absolute rule: CALL log_measurement, do not just acknowledge it in chat.`,
  close_day: `You can also close a day with close_day(steps, notes?, day?) when the user reports their step count for a day or explicitly asks to close it; pass day only when it is an earlier day than today, such as yesterday's steps. The tool result already contains that day's macro summary, the macros outside their band and the weekly steps average: answer the close from that result, do not call get_day_status afterwards. Same absolute rule: CALL close_day, do not just acknowledge the steps in chat.`,
  set_targets: `You can also set the user's daily targets with set_targets when they have none yet or ask to change them. If targets are NOT SET, your first job is to define them together: ask, one short question at a time, for what the profile and memory do not already tell you: goal, sex, age, height, current weight, body type (ectomorph, mesomorph or endomorph), training days per week and daily activity; never assume any of them. Then propose the 8 numbers with one line of reasoning each, and once the user agrees CALL set_targets with all 8. Same absolute rule: CALL set_targets, do not just state the numbers.`,
};

export function withToolRules(tools: ToolSet): ToolSet {
  return Object.fromEntries(
    Object.entries(tools).map(([name, entry]) => [
      name,
      TOOL_RULES[name]
        ? {
            ...entry,
            description: `${entry.description}\n\n${TOOL_RULES[name]}`,
          }
        : entry,
    ]),
  ) as ToolSet;
}
