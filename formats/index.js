/**
 * GAME REGISTRY
 *
 * Every game of the evening is listed here with id, name and color.
 * - If a folder `formats/<id>/` with `server.js` and `client.js` exists,
 *   the game is playable.
 * - Without a folder, the game only appears in the chapter bar and is
 *   marked "not built yet" in the host view.
 *
 * The order of the evening is set in `config.json` (gameOrder), the global
 * points per game in `config.json` (globalPoints), and the half-time break
 * in `config.json` (halfTimeAfterGame).
 *
 * Colors: please pick from the test-card palette
 *   #C9C6BD  #D8C12F  #3DB2BE  #44A35A  #B0479B  #C9362E  #2C4BA8
 */
export default [
  { id: 'last-one-talking', name: 'Last One Talking', color: '#D8C12F' },
  { id: 'countrivia', name: 'Countrivia', color: '#3DB2BE' },
  { id: 'jam-session', name: 'Jam Session', color: '#44A35A' },
  { id: 'board-meeting', name: 'Board Meeting', color: '#B0479B' },
  { id: 'same-frequency', name: 'Same Frequency', color: '#C9362E' },
  { id: 'survey-says', name: 'Survey Says', color: '#2C4BA8' },
];
