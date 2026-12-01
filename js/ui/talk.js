var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.talk = (function () {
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
    Mopapa.pet.say('Okay, I dropped that one. Your text is still in the box.');
  }

  function renderSources(result) {
    var box = document.getElementById('answer-sources');
    if (!box) return;

    box.innerHTML = '';

    result = result || {};
    var entries = Array.isArray(result.sources)
      ? result.sources
      : [];
    var answer = String(result.answer || '');
    var status = document.createElement('div');

    status.className = 'source-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    if (answer.indexOf('Which occurrence do you mean?') !== -1) {
      status.textContent =
        'Clarification needed. More than one occurrence could fit. Check the entries below.';
    } else if (
      answer.indexOf('I could not find an exact match') !== -1
    ) {
      status.textContent =
        'Closest matches only. These are related saved entries, not an exact match.';
    } else if (result.missed) {
      status.textContent =
        'No reliable match found. Try different words or check your rooms.';
    } else if (entries.length) {
      status.textContent =
        'Saved evidence attached: ' + entries.length +
        ' ' + (entries.length === 1 ? 'memory.' : 'memories.');
    } else {
      status.textContent =
        'No saved evidence attached. This response is not linked to a saved entry.';
    }

    box.appendChild(status);

    if (!entries.length) {
      box.hidden = false;
      return;
    }

    var heading = document.createElement('div');
    heading.className = 'source-heading';
    heading.textContent = entries.length > 1
      ? 'Possible evidence. Select an entry to improve future answers, or open it to inspect the original:'
      : 'Evidence from your saved entries. Select it to improve future answers, or open it to inspect the original:';
    box.appendChild(heading);

    entries.forEach(function (entry) {
      var item = document.createElement('div');
      item.className = 'source-item';

      var card = document.createElement('div');
      card.className = 'source-entry tappable';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute(
        'aria-label',
        'Select this saved source to improve future answers: ' +
          entry.text
      );

      var choose = function () { chooseSource(entry, card); };

      card.addEventListener('click', choose);
      card.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          choose();
        }
      });

      var text = document.createElement('div');
      text.textContent = entry.text;
      card.appendChild(text);

      var meta = document.createElement('div');
      meta.className = 'source-meta';
      var room = Mopapa.roomById(entry.room);
      var parts = [room ? room.name : 'Saved entry'];
      if (entry.when) {
        parts.push(Mopapa.rules.describe(
          Mopapa.rules.dateForEntry(entry.when, entry.hasTime),
          entry.hasTime
        ));
      }
      if (entry.created) {
        var created = new Date(entry.created);
        if (!isNaN(created.getTime())) {
          parts.push('logged ' + created.toLocaleDateString());
        }
      }
      meta.textContent = parts.join(', ');
      card.appendChild(meta);

      var openButton = document.createElement('button');
      openButton.type = 'button';
      openButton.className = 'source-open';
      openButton.textContent = 'Open memory';
      openButton.setAttribute(
        'aria-label',
        'Open saved memory: ' + entry.text
      );

      openButton.addEventListener('click', function () {
        if (Mopapa.room && Mopapa.room.open) {
          Mopapa.room.open(entry.room, entry.id);
        }
      });

      item.appendChild(card);
      item.appendChild(openButton);
      box.appendChild(item);
    });
    box.hidden = false;
  }

  function chooseSource(entry, card) {
    if (!lastQuestion || !Mopapa.ask.confirmSource) return;

    if (Mopapa.ask.confirmSource(lastQuestion, entry.id)) {
      card.classList.add('chosen');
      Mopapa.pet.say('Got it. I will remember that one for questions like that.');
      if (Mopapa.askLearningUI) Mopapa.askLearningUI.render();
    } else {
      Mopapa.pet.say("I couldn't save that on your device, so I won't remember it.");
    }
  }

  function teachAliasFrom(a, b) {
    if (Mopapa.ask.teachAlias(a, b)) {
      input.value = '';
      input.focus();
      Mopapa.pet.say('Okay. When you ask, I will treat "' + a + '" and "' + b + '" as the same thing.');
      if (Mopapa.askLearningUI) Mopapa.askLearningUI.render();
    } else {
      Mopapa.pet.say("I couldn't save that, so I won't use it. Use one word each, for example: by GP I mean doctor.");
    }
  }

  function submit() {
    var text = input.value.trim();
    if (!text || busy) return;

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

    var result = Mopapa.ask.answer(text);

    Mopapa.pet.say(result.answer + (result.missed
      ? ' If I should treat two words as the same, tell me, for example: by GP I mean doctor.'
      : ''));

    if (result.missed && Mopapa.ask.logUnanswered(text) && Mopapa.askLearningUI) {
      Mopapa.askLearningUI.render();
    }

    renderSources(result);

    Mopapa.pet.react(result.sources.length ? 'helpful' : 'curious');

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
    var parse = Mopapa.rules.parse(text, new Date());
    var res = Mopapa.sorter.classify(text, parse);
    var ctx = { text: text, parse: parse, money: Mopapa.rules.money(text) };
    if (res.confident) {
      ctx.room = res.room;
    } else {
      // Room suggestions are optional. Uncertain entries go to Notes without a prompt.
      ctx.room = 'notes';
    }
    afterRoom(ctx);
  }

  function afterRoom(ctx) {
    var room = Mopapa.roomById(ctx.room);
    if (room.dated && ctx.parse) {
      var d = Mopapa.rules.describe(ctx.parse.date, ctx.parse.hasTime);
      Mopapa.pet.say('I read that as ' + d + '. Right?');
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
    var room = Mopapa.roomById(ctx.room);
    var dateOnly = withDate && !ctx.parse.hasTime
      ? ctx.parse.date.getFullYear() + '-' +
        String(ctx.parse.date.getMonth() + 1).padStart(2, '0') + '-' +
        String(ctx.parse.date.getDate()).padStart(2, '0')
      : null;

    var r = Mopapa.entries.add({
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

      if (Mopapa.store.saveError() === 'readonly') {
        Mopapa.pet.say(
          'This tab is read-only because Mopapa is already open in another tab. Your text is still in the box. Close the other tab, then reload this one to make changes.'
        );
      } else if (Mopapa.store.saveError() === 'conflict') {
        Mopapa.pet.say(
          'Another tab changed your saved data. I kept your text in the box, and I did not overwrite the newer data. Copy your text, reload Mopapa, then add it again.'
        );
      } else if (Mopapa.store.saveError() === 'recovery') {
        Mopapa.pet.say(
          "I haven't saved this because some original data could not be preserved. Download the original data, keep it safe, then restore a valid backup. Your text is still in the box."
        );
      } else if (Mopapa.store.saveError() === 'quota') {
        Mopapa.pet.say(
          "Your browser storage may be full. I couldn't save this memory. Your text is still in the box. Copy it somewhere safe before freeing storage space and trying again."
        );
      } else {
        Mopapa.pet.say(
          "I couldn't save this on your device. Your text is still in the box. Copy it somewhere safe before trying again."
        );
      }

      Mopapa.room.renderRooms();
      Mopapa.refreshPanels();
      return;
    }

    input.value = '';
    input.focus();
    var line = 'Filed under ' + room.name.toLowerCase() + '.';
    if (withDate) line += ' ' + Mopapa.rules.describe(ctx.parse.date, ctx.parse.hasTime) + '.';
    if (ctx.money) line += ' ' + ctx.money + ' noted.';
    Mopapa.pet.say(line);
    Mopapa.pet.bounce();
    Mopapa.room.renderRooms();
    Mopapa.refreshPanels();
  }

  return { init: init };
})();
