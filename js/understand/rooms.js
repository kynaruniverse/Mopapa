var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.rooms = [
  { id: 'todo', name: 'To-dos', icon: 'check', dated: true, words: [
    'remind me', 'reminder', 'dont forget', 'to do', 'todo',
    'remember to', 'call', 'email', 'pay', 'book', 'renew',
    'finish', 'send', 'tidy', 'clean'
  ]},
  { id: 'appointments', name: 'Appointments', icon: 'calendar', dated: true, words: [
    'appointment', 'doctor', 'doctors', 'dentist', 'dental', 'gp', 'hospital',
    'meeting', 'interview', 'optician', 'vet', 'haircut', 'barber',
    'check up', 'checkup', 'consultation', 'physio', 'scan'
  ]},
  { id: 'wishlist', name: 'Wish list', icon: 'gift', words: [
    'wishlist', 'wish list', 'i want', 'want to buy', 'wanna buy', 'buy',
    'purchase', 'treat myself', 'would love', 'save up for'
  ]},
  { id: 'feelings', name: 'Feelings', icon: 'heart', words: [
    'i feel', 'im feeling', 'feeling', 'feel', 'happy', 'sad', 'anxious',
    'stressed', 'tired', 'angry', 'excited', 'lonely', 'proud', 'overwhelmed',
    'calm', 'worried', 'good day', 'bad day', 'rough day', 'great day', 'mood'
  ]},
  { id: 'ideas', name: 'Ideas', icon: 'idea', words: [
    'idea for', 'idea', 'what if', 'maybe i could', 'could build',
    'brainstorm', 'concept', 'invention', 'imagine', 'project idea'
  ]},
  { id: 'notes', name: 'Notes', icon: 'note', words: [
    'note', 'notes', 'fyi', 'remember that', 'keep in mind', 'fact'
  ]}
];

Gregoir.roomById = function (id) {
  for (var i = 0; i < Gregoir.rooms.length; i++) {
    if (Gregoir.rooms[i].id === id) return Gregoir.rooms[i];
  }
  return { id: 'unsorted', name: 'Unsorted', icon: 'inbox', words: [] };
};

Gregoir.refreshPanels = function () {
  if (Gregoir.keepsakesUI) Gregoir.keepsakesUI.render();
  if (Gregoir.agendaUI) Gregoir.agendaUI.render();
  if (Gregoir.resurfaceUI) Gregoir.resurfaceUI.refresh();
  if (Gregoir.searchUI) Gregoir.searchUI.refresh();
  if (Gregoir.tagExplorerUI) Gregoir.tagExplorerUI.render();
};