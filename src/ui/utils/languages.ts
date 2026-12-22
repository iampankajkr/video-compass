export const LANGUAGES = [
  ['en', 'English'],
  ['hi', 'Hindi'],
  ['ar', 'Arabic'],
  ['bn', 'Bengali'],
  ['zh', 'Chinese'],
  ['nl', 'Dutch'],
  ['fr', 'French'],
  ['de', 'German'],
  ['gu', 'Gujarati'],
  ['id', 'Indonesian'],
  ['it', 'Italian'],
  ['ja', 'Japanese'],
  ['kn', 'Kannada'],
  ['ko', 'Korean'],
  ['ml', 'Malayalam'],
  ['mr', 'Marathi'],
  ['pl', 'Polish'],
  ['pt', 'Portuguese'],
  ['pa', 'Punjabi'],
  ['ru', 'Russian'],
  ['es', 'Spanish'],
  ['ta', 'Tamil'],
  ['te', 'Telugu'],
  ['tr', 'Turkish'],
  ['uk', 'Ukrainian'],
  ['ur', 'Urdu'],
  ['vi', 'Vietnamese'],
] as const;

/** Keeps a saved value selectable even when it is not in the list. */
export function withCurrent(
  options: ReadonlyArray<readonly [string, string]>,
  current: string,
): ReadonlyArray<readonly [string, string]> {
  return options.some(([value]) => value === current) ? options : [[current, current], ...options];
}
