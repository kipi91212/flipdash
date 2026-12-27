/* levels.js: the names of the difficulties, and the main levels behind the Play button. */

/* Every difficulty, from easiest to hardest. Levels name one by its place in this list: 1 is Copper I. */
const TIERS = [
  { name: 'Copper I' }, { name: 'Copper II' }, { name: 'Copper III' },                                                                      // 1 to 3
  { name: 'Iron I' }, { name: 'Iron II' }, { name: 'Iron III' },                                                                            // 4 to 6
  { name: 'Gold I' }, { name: 'Gold II' }, { name: 'Gold III' },                                                                            // 7 to 9
  { name: 'Diamond I', gem: true }, { name: 'Diamond II', gem: true }, { name: 'Diamond III', gem: true }, { name: 'Diamond IV', gem: true }, { name: 'Diamond V', gem: true }   // 10 to 14
];

/* The three main levels are PLACEHOLDERS. To put in your own:
 *   1. Build a level in the editor and download it (or copy its code).
 *   2. Paste the code between the quotes after `code:` below. It starts with FD1|.
 *   3. Change the name, blurb and difficulty (1 to 14, see TIERS above), and delete `placeholder: true`.
 * To add a level, copy a whole { ... } entry and give it its own `id`. The id is what
 * a player's progress is saved under, so do not change it afterwards.
 */
const MAIN_LEVELS = [
  {
    id: 'warm-up', name: 'Warm up', blurb: 'Blocks and spikes', difficulty: 1, placeholder: true,
    code: 'FD1|Warm%20up|sunburst|0|s 16,0 28,0 39,0 40,0 78,0 98,1 105,0 106,0 107,0 108,0 109,0 110,0 111,0 112,0 113,0 114,0 115,0 116,0 117,0 118,0 119,0 120,0 132,0 133,0 170,0|m 27,0 54,0 55,0 60,0 61,0 81,0 147,0 148,0 149,0 154,0 155,0 156,0|b 50,0 51,0 52,0 53,0 56,0 56,1 57,0 57,1 58,0 58,1 59,0 59,1 62,0 62,1 62,2 63,0 63,1 63,2 64,0 64,1 64,2 65,0 65,1 65,2 66,0 66,1 66,2 67,0 67,1 67,2 79,0 80,0 92,0 93,0 94,0 95,0 96,0 97,0 98,0 99,0 100,0 101,0 102,0 103,0 104,0 143,0 144,0 145,0 146,0 150,0 150,1 151,0 151,1 152,0 152,1 153,0 153,1 157,0 158,0 159,0 160,0|h 108,1 109,1 110,1 113,2 114,2 115,2 118,1 119,1 120,1 121,1'
  },
  {
    id: 'golden-arc', name: 'Golden arc', blurb: 'Yellow orbs', difficulty: 2, placeholder: true,
    code: 'FD1|Golden%20arc|lagoon|1|s 15,0 27,0 28,0 29,0 30,0 31,0 32,0 48,0 49,0 50,0 51,0 52,0 53,0 54,0 78,0 79,0 80,0 81,0 82,0 83,0 84,0 85,0 85,6,2 86,0 87,0 88,0 89,0 90,0 91,0 92,0 112,0 113,0 114,0 115,0 116,0 117,0 118,0 119,0 120,0 121,0 122,0 123,0 147,0 148,0 149,0 150,0 151,0 152,0 153,0 154,0 154,5,2 155,0 156,0 157,0 158,0 159,0 160,0 161,0 162,0 163,0 164,0 165,0 166,0 167,0 168,0 186,0|y 28,2 50,3 74,2 95,8 114,3 119,3 142,2 169,7|b 44,0 45,0 46,0 47,0 55,0 55,1 56,0 56,1 57,0 57,1 58,0 58,1 59,0 59,1 60,0 60,1 72,7 73,7 74,7 75,7 76,7 77,7 78,7 79,7 80,7 81,7 82,7 83,7 84,7 85,7 86,7 87,7 88,7 89,7 90,7 91,7 92,7 108,0 109,0 110,0 111,0 124,0 125,0 126,0 127,0 128,0 129,0 140,6 141,6 142,6 143,6 144,6 145,6 146,6 147,6 148,6 149,6 150,6 151,6 152,6 153,6 154,6 155,6 156,6 157,6 158,6 159,6 160,6 161,6 162,6 163,6 164,6 165,6 166,6'
  },
  {
    id: 'flip-side', name: 'Flip side', blurb: 'Blue orbs', difficulty: 3, placeholder: true,
    code: 'FD1|Flip%20side|orchard|2|b 14,5 15,5 16,5 17,5 18,5 19,5 20,5 21,5 22,5 23,5 24,5 25,5 26,5 27,5 28,5 29,5 30,5 31,5 32,5 33,5 34,5 35,5 36,5 37,5 38,5 56,4 57,4 58,4 59,4 60,4 61,4 62,4 63,4 64,4 65,4 66,4 67,4 68,4 69,4 70,4 71,4 72,4 78,6 79,6 80,6 81,6 82,6 83,6 84,6 85,6 86,6 87,6 88,6 89,6 90,6 91,6 92,6 93,6 94,6 106,0 107,0 108,0 109,0 111,6 112,6 113,6 114,6 115,6 116,6 117,6 118,6 119,6 120,6 121,6 122,6 123,6 124,6 125,6 126,6 127,6 128,6 129,6 130,6 141,6 142,6 143,6 144,6 145,6 146,6 147,6 148,6 149,6 150,6 151,6 152,6 153,6 154,6 155,6 156,6 157,6 158,6 159,6 160,6|u 16,0 37,4 58,0 71,3 80,0 92,5 112,2 129,5 158,5|s 21,0 22,0 23,0 24,0 25,0 26,0 27,0 28,0 29,0 29,4,2 30,0 31,0 32,0 33,0 34,0 49,0 63,0 64,0 65,0 66,0 67,0 68,0 69,0 70,0 71,0 72,0 85,0 86,0 87,0 88,0 89,0 90,0 91,0 92,0 110,0 111,0 112,0 113,0 114,0 115,0 116,0 117,0 118,0 119,0 120,0 121,0 122,0 122,5,2 123,0 124,0 147,0 148,0 149,0 150,0 151,0 152,0 153,0 154,0 155,0 156,0 172,0 173,0|y 143,2'
  },
];
