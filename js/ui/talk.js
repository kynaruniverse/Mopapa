var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.talk = (function () {
  var input, form, box, keepMode, askMode, sendButton;
  var busy = false, composing = false, lastQuestion = '';
  var mode = 'keep';

  function init() {
    input = document.getElementById('talk-input');
    form = document.getElementById('talk-form');
    box = document.getElementById('confirm');
    keepMode = document.getElementById('talk-mode-keep');
    askMode = document.getElementById('talk-mode-ask');
    sendButton = document.getElementById('send');

    keepMode.addEventListener('click', function () {
      setMode('keep');
    });

    askMode.addEventListener('click', function () {
      setMode('ask');
    });

    setMode('keep');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      submit();
    });

    input.addEventListener('compositionstart', function () {
      composing = true;
    });

    input.addEventListener('compositionend', function () {
      composing = false;
    });

    input.addEventListener('keydown', function (e) {
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !composing &&
        !e.isComposing &&
        e.keyCode !== 229
      ) {
        e.preventDefault();
        submit();
      }
    });
  }

  function setMode(next) {
    mode = next === 'ask' ? 'ask' : 'keep';

    keepMode.setAttribute(
      'aria-pressed',
      mode === 'keep' ? 'true' : 'false'
    );

    askMode.setAttribute(
      'aria-pressed',
      mode === 'ask' ? 'true' : 'false'
    );

    sendButton.textContent = 'Send';

    input.placeholder = mode === 'ask'
      ? 'Ask about something you have saved…'
      : 'Write something to remember…';
  }
  
  function showChoices(list) {
    busy = true;
    input.disabled = true;
    keepMode.disabled = true;
    askMode.disabled = true;
    sendButton.disabled = true;
    box.innerHTML = '';
    list.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (c.primary ? ' primary' : '');
      b.textContent = c.label;
      b.addEventListener('click', c.fn);
      box.appendChild(b);
    });
    box.hidden = false;
  }

  function endChoices() {
    box.hidden = true;
    box.innerHTML = '';
    busy = false;
    input.disabled = false;
    keepMode.disabled = false;
    askMode.disabled = false;
    sendButton.disabled = false;
  }

  function cancel() {
    endChoices();
    Gregoir.pet.say('Okay, I dropped that one. Your text is still in the box.');
  }

  function renderSources(result) {
    Gregoir.askSourcesUI.render(result, chooseSource);
  }

  function chooseSource(entry, card) {
    if (!lastQuestion || !Gregoir.ask.confirmSource) return;

    if (Gregoir.ask.confirmSource(lastQuestion, entry.id)) {
      card.classList.add('chosen');
      Gregoir.pet.say('Got it. I will remember that one for questions like that.');
      if (Gregoir.askLearningUI) Gregoir.askLearningUI.render();
    } else {
      Gregoir.pet.say("I couldn't save that on your device, so I won't remember it.");
    }
  }

  function teachAliasFrom(a, b) {
    if (Gregoir.ask.teachAlias(a, b)) {
      input.value = '';
      input.focus();
      Gregoir.pet.say('Okay. When you ask, I will treat "' + a + '" and "' + b + '" as the same thing.');
      if (Gregoir.askLearningUI) Gregoir.askLearningUI.render();
    } else {
      Gregoir.pet.say("I couldn't save that, so I won't use it. Use one word each, for example: by GP I mean doctor.");
    }
  }

  function submit() {
    var text = input.value.trim();
    if (!text || busy) return;

    if (Gregoir.vaultSearchUI) Gregoir.vaultSearchUI.clear();

    var taught = text.match(/^by\s+["“']?([a-z0-9]{2,30})["”']?\s+i\s+mean\s+["“']?([a-z0-9]{2,30})["”']?\s*\.?$/i);

    if (mode === 'ask' && taught) {
      teachAliasFrom(taught[1], taught[2]);
      return;
    }

    if (mode === 'ask') {
      noAnswer(text);
      return;
    }

    fileIt(text);
  }

  function noAnswer(text) {
    lastQuestion = text;

    var result = Gregoir.ask.answer(text);

    Gregoir.pet.say(result.answer + (result.missed
      ? ' If I should treat two words as the same, tell me, for example: by GP I mean doctor.'
      : ''));

    if (result.missed && Gregoir.ask.logUnanswered(text) && Gregoir.askLearningUI) {
      Gregoir.askLearningUI.render();
    }

    renderSources(result);

    if (Gregoir.vaultSearchUI) Gregoir.vaultSearchUI.show(text);

    Gregoir.pet.react(result.sources.length ? 'helpful' : 'curious');

    if (result.missed) {
      showChoices([
        {
          label: 'Keep this instead',
          primary: true,
          fn: function () {
            endChoices();
            fileIt(text);
          }
        },
        {
          label: 'Not now',
          fn: cancel
        }
      ]);
    }
  }

  function fileIt(text) {
    var parse = Gregoir.rules.parse(text, new Date());
    var res = Gregoir.sorter.classify(text, parse);
    var ctx = { text: text, parse: parse, money: Gregoir.rules.money(text) };
    if (res.confident) {
      ctx.room = res.room;
    } else {
      // Room suggestions are optional. Uncertain entries go to Notes without a prompt.
      ctx.room = 'notes';
    }
    afterRoom(ctx);
  }

  function afterRoom(ctx) {
    var room = Gregoir.roomById(ctx.room);
    if (room.dated && ctx.parse) {
      var d = Gregoir.rules.describe(ctx.parse.date, ctx.parse.hasTime);
      Gregoir.pet.say('I read that as ' + d + '. Right?');
      showChoices([
        { label: 'Yes', primary: true, fn: function () { save(ctx, true); } },
        { label: 'No, file without a date', fn: function () { save(ctx, false); } },
        { label: 'Cancel', fn: cancel }
      ]);
    } else {
      save(ctx, false);
    }
  }

  function save(ctx, withDate) {
    endChoices();
    var room = Gregoir.roomById(ctx.room);
    var dateOnly = withDate && !ctx.parse.hasTime
      ? ctx.parse.date.getFullYear() + '-' +
        String(ctx.parse.date.getMonth() + 1).padStart(2, '0') + '-' +
        String(ctx.parse.date.getDate()).padStart(2, '0')
      : null;

    var r = Gregoir.entries.add({
      text: ctx.text,
      room: ctx.room,
      when: !withDate
        ? null
        : ctx.parse.hasTime
          ? ctx.parse.date.toISOString()
          : dateOnly,
      hasTime: withDate && ctx.parse.hasTime,
      amount: ctx.money
    });

    if (!r.saved) {
      input.value = ctx.text;

      if (Gregoir.store.saveError() === 'readonly') {
        Gregoir.pet.say(
          'This tab is read-only because Gregoir is already open in another tab. Your text is still in the box. Close the other tab, then reload this one to make changes.'
        );
      } else if (Gregoir.store.saveError() === 'conflict') {
        Gregoir.pet.say(
          'Another tab changed your saved data. I kept your text in the box, and I did not overwrite the newer data. Copy your text, reload Gregoir, then add it again.'
        );
      } else if (Gregoir.store.saveError() === 'recovery') {
        Gregoir.pet.say(
          "I haven't saved this because some original data could not be preserved. Download the original data, keep it safe, then restore a valid backup. Your text is still in the box."
        );
      } else if (Gregoir.store.saveError() === 'quota') {
        Gregoir.pet.say(
          "Your browser storage may be full. I couldn't save this memory. Your text is still in the box. Copy it somewhere safe before freeing storage space and trying again."
        );
      } else {
        Gregoir.pet.say(
          "I couldn't save this on your device. Your text is still in the box. Copy it somewhere safe before trying again."
        );
      }

      Gregoir.room.renderRooms();
      Gregoir.refreshPanels();
      return;
    }

    input.value = '';
    input.focus();
    var line = 'Filed under ' + room.name.toLowerCase() + '.';
    if (withDate) line += ' ' + Gregoir.rules.describe(ctx.parse.date, ctx.parse.hasTime) + '.';
    if (ctx.money) line += ' ' + ctx.money + ' noted.';
    Gregoir.pet.say(line);
    Gregoir.pet.bounce();
    Gregoir.room.renderRooms();
    Gregoir.refreshPanels();
  }

  return { init: init };
})();
