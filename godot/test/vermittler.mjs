// Eigener Vermittler zum Prüfen auf Port 9000. Wie der öffentliche von PeerJS trennt er, wer keine echten PeerJS-Nachrichten schickt
import { PeerServer } from 'peer';
const text = (x) => typeof x === 'string' && x.length > 0;
const fine = {
  HEARTBEAT: () => true,
  OFFER: (p) => p?.sdp?.type === 'offer' && p.sdp.sdp?.startsWith('v=0') && p.type === 'data' && text(p.connectionId) && text(p.label) && text(p.serialization),
  ANSWER: (p) => p?.sdp?.type === 'answer' && p.sdp.sdp?.startsWith('v=0') && p.type === 'data' && text(p.connectionId),
  CANDIDATE: (p) => p?.candidate?.candidate?.startsWith('candidate:') && p.type === 'data' && text(p.connectionId),
  LEAVE: () => true,
};
PeerServer({ port: 9000, host: '127.0.0.1', path: '/' }).on('message', (client, m) => {
  if (fine[m.type]?.(m.payload)) return;
  console.log('FEHLER: keine echte PeerJS-Nachricht:', JSON.stringify(m).slice(0, 200));
  client.getSocket()?.close();
});
