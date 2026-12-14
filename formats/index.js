/**
 * GAME REGISTRY
 *
 * Every game of the evening is listed here with id, name and color.
 * - If a folder `formats/<id>/` with `server.js` and `client.js` exists,
 *   the game is playable.
 * - Without a folder, the game only appears as a (non-selectable) entry
 *   in the chapter bar.
 *
 * The order of the evening is set in `config.json` (gameOrder).
 * Games missing there are appended at the end.
 *
 * Colors: please pick from the test-card palette
 *   #C9C6BD  #D8C12F  #3DB2BE  #44A35A  #B0479B  #C9362E  #2C4BA8
 */
export default [
  { id: 'last-one-talking', name: 'Last One Talking', color: '#D8C12F' },
  { id: 'quiz', name: 'Classic Quiz', color: '#3DB2BE' },
  { id: 'countrivia', name: 'Countrivia', color: '#44A35A' },
  { id: 'wavelength', name: 'Wavelength', color: '#B0479B' },
  { id: 'bluff', name: 'Bluff', color: '#2C4BA8' },
  { id: 'familyfeud', name: 'Family Feud', color: '#C9362E' },
];
