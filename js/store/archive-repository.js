var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveRepository = (function () {
  var DATABASE_NAME = 'gregoir-archive-v1';
  var DATABASE_VERSION = 1;

  function validIdentifier(value) {
    return typeof value === 'string' &&
      value.trim().length > 0;
  }

  function isPlainObject(value) {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      return false;
    }

    var prototype = Object.getPrototypeOf(value);

    return prototype === Object.prototype ||
      prototype === null;
  }

  function validRecord(record) {
    return isPlainObject(record) &&
      validIdentifier(record.id);
  }

  function validCollections(conversations, messages) {
    if (
      !Array.isArray(conversations) ||
      !Array.isArray(messages)
    ) {
      return false;
    }

    var conversationIds = Object.create(null);
    var messageIds = Object.create(null);

    for (var i = 0; i < conversations.length; i++) {
      var conversation = conversations[i];

      if (
        !validRecord(conversation) ||
        conversationIds[conversation.id]
      ) {
        return false;
      }

      conversationIds[conversation.id] = true;
    }

    for (var j = 0; j < messages.length; j++) {
      var message = messages[j];

      if (
        !validRecord(message) ||
        messageIds[message.id] ||
        !validIdentifier(message.conversationId) ||
        !conversationIds[message.conversationId]
      ) {
        return false;
      }

      messageIds[message.id] = true;
    }

    return true;
  }

  function snapshotSchemaV3Value(value) {
    var integrity = Gregoir.archiveIntegrity;

    if (
      !integrity ||
      typeof integrity.canonicalize !== 'function'
    ) {
      throw new Error('Archive canonicalization is unavailable');
    }

    return JSON.parse(integrity.canonicalize(value));
  }

  function create(host, options) {
    options = options || {};

    if (
      !host ||
      !host.indexedDB ||
      typeof host.indexedDB.open !== 'function'
    ) {
      throw new TypeError('A compatible IndexedDB host is required');
    }

    var databaseName = options.databaseName || DATABASE_NAME;
    var databaseVersion = options.version || DATABASE_VERSION;
    var databasePromise = null;
    var validationMode = options.validationMode === undefined
      ? 'generic'
      : options.validationMode;
    var schemaV3Validation = validationMode === 'schema-v3';

    if (
      validationMode !== 'generic' &&
      validationMode !== 'schema-v3'
    ) {
      throw new TypeError('Invalid archive validation mode');
    }

    if (
      schemaV3Validation &&
      (
        !Gregoir.archiveValidation ||
        typeof Gregoir.archiveValidation
          .validSchemaV3ArchiveRepositoryCollections !== 'function'
      )
    ) {
      throw new TypeError('Schema-v3 archive validation is unavailable');
    }

    if (
      typeof databaseName !== 'string' ||
      !databaseName.trim() ||
      typeof databaseVersion !== 'number' ||
      !isFinite(databaseVersion) ||
      Math.floor(databaseVersion) !== databaseVersion ||
      databaseVersion < 1
    ) {
      throw new TypeError('Invalid archive database configuration');
    }

    function openDatabase() {
      if (databasePromise) return databasePromise;

      databasePromise = new Promise(function (resolve, reject) {
        var request;

        try {
          request = host.indexedDB.open(
            databaseName,
            databaseVersion
          );
        } catch (error) {
          reject(error);
          return;
        }

        var settled = false;

        request.onupgradeneeded = function () {
          var database = request.result;

          if (!database.objectStoreNames.contains('conversations')) {
            database.createObjectStore('conversations', {
              keyPath: 'id'
            });
          }

          if (!database.objectStoreNames.contains('messages')) {
            var messages = database.createObjectStore('messages', {
              keyPath: 'id'
            });

            messages.createIndex(
              'conversationId',
              'conversationId',
              { unique: false }
            );
          }

          if (!database.objectStoreNames.contains('metadata')) {
            database.createObjectStore('metadata', {
              keyPath: 'key'
            });
          }
        };

        request.onblocked = function () {
          if (settled) return;

          settled = true;
          reject(new Error('Archive database opening was blocked'));
        };

        request.onerror = function () {
          if (settled) return;

          settled = true;
          reject(
            request.error ||
            new Error('Archive database could not be opened')
          );
        };

        request.onsuccess = function () {
          var database = request.result;

          if (settled) {
            database.close();
            return;
          }

          settled = true;

          database.onversionchange = function () {
            database.close();
            databasePromise = null;
          };

          resolve(database);
        };
      });

      databasePromise = databasePromise.catch(function (error) {
        databasePromise = null;
        throw error;
      });

      return databasePromise;
    }

    function transact(storeNames, mode, operation, allowRuntime) {
      var selectedStores = storeNames.slice();
    
      if (
        mode === 'readwrite' &&
        selectedStores.indexOf('metadata') === -1
      ) {
        selectedStores.push('metadata');
      }
    
      return openDatabase().then(function (database) {
        return new Promise(function (resolve, reject) {
          var transaction;
          var result;
          var failure = null;
          var settled = false;
    
          function fail(error) {
            if (settled) return;
    
            failure = error ||
              new Error('Archive transaction failed');
    
            try {
              transaction.abort();
            } catch (abortError) {
              if (!settled) {
                settled = true;
                reject(failure);
              }
            }
          }
    
          function runOperation() {
            if (settled) return;
    
            try {
              operation(
                transaction,
                function (value) {
                  result = value;
                },
                fail
              );
            } catch (error) {
              fail(error);
            }
          }
    
          try {
            transaction = database.transaction(
              selectedStores,
              mode
            );
    
            transaction.oncomplete = function () {
              if (settled) return;
    
              settled = true;
              resolve(result);
            };
    
            transaction.onabort = function () {
              if (settled) return;
    
              settled = true;
              reject(
                failure ||
                transaction.error ||
                new Error('Archive transaction was aborted')
              );
            };
    
            transaction.onerror = function () {
              if (!failure) {
                failure = transaction.error ||
                  new Error('Archive transaction failed');
              }
            };
    
            if (
              mode === 'readwrite' &&
              allowRuntime !== true
            ) {
              requestResult(
                transaction.objectStore('metadata').get('runtime'),
                function (record) {
                  if (record) {
                    fail(new Error(
                      'Legacy archive writes are disabled after runtime activation'
                    ));
                    return;
                  }
    
                  runOperation();
                },
                fail
              );
    
              return;
            }
    
            runOperation();
          } catch (error) {
            fail(error);
          }
        });
      });
    }

    function requestResult(request, callback, fail) {
      request.onsuccess = function () {
        callback(request.result);
      };

      request.onerror = function () {
        fail(
          request.error ||
          new Error('Archive database request failed')
        );
      };
    }

    function validCandidateCollections(conversations, messages) {
      if (schemaV3Validation) {
        return Gregoir.archiveValidation
          .validSchemaV3ArchiveRepositoryCollections(
            conversations,
            messages
          );
      }

      return validCollections(conversations, messages);
    }

    function orderedRecordsByManifest(records, order) {
      if (
        !Array.isArray(records) ||
        !Array.isArray(order) ||
        records.length !== order.length
      ) {
        return null;
      }

      var byId = Object.create(null);

      for (var i = 0; i < records.length; i++) {
        var record = records[i];

        if (
          !record ||
          typeof record.id !== 'string' ||
          Object.prototype.hasOwnProperty.call(byId, record.id)
        ) {
          return null;
        }

        byId[record.id] = record;
      }

      var ordered = [];

      for (var j = 0; j < order.length; j++) {
        var id = order[j];

        if (
          typeof id !== 'string' ||
          !Object.prototype.hasOwnProperty.call(byId, id)
        ) {
          return null;
        }

        ordered.push(byId[id]);
        delete byId[id];
      }

      if (Object.keys(byId).length !== 0) {
        return null;
      }

      return ordered;
    }

    function readCollections(transaction, callback, fail) {
      var conversations = null;
      var messages = null;

      function finishIfReady() {
        if (conversations === null || messages === null) {
          return;
        }

        callback(conversations, messages);
      }

      requestResult(
        transaction.objectStore('conversations').getAll(),
        function (records) {
          conversations = records;
          finishIfReady();
        },
        fail
      );

      requestResult(
        transaction.objectStore('messages').getAll(),
        function (records) {
          messages = records;
          finishIfReady();
        },
        fail
      );
    }
    
    function loadAll() {
      return transact(
        ['conversations', 'messages'],
        'readonly',
        function (transaction, setResult, fail) {
          var conversations = null;
          var messages = null;

          function finishIfReady() {
            if (conversations === null || messages === null) return;

            setResult({
              conversations: conversations,
              messages: messages
            });
          }

          requestResult(
            transaction.objectStore('conversations').getAll(),
            function (records) {
              conversations = records;
              finishIfReady();
            },
            fail
          );

          requestResult(
            transaction.objectStore('messages').getAll(),
            function (records) {
              messages = records;
              finishIfReady();
            },
            fail
          );
        }
      );
    }

    function loadConversation(conversationId) {
      if (!validIdentifier(conversationId)) {
        return Promise.reject(
          new TypeError('A conversation ID is required')
        );
      }

      return transact(
        ['conversations', 'messages'],
        'readonly',
        function (transaction, setResult, fail) {
          var conversation = undefined;
          var messages = null;

          function finishIfReady() {
            if (
              conversation === undefined ||
              messages === null
            ) {
              return;
            }

            messages.sort(function (a, b) {
              var aSequence =
                typeof a.sequence === 'number' &&
                isFinite(a.sequence)
                  ? a.sequence
                  : null;

              var bSequence =
                typeof b.sequence === 'number' &&
                isFinite(b.sequence)
                  ? b.sequence
                  : null;

              if (
                aSequence !== null &&
                bSequence !== null &&
                aSequence !== bSequence
              ) {
                return aSequence - bSequence;
              }

              if (aSequence !== null && bSequence === null) {
                return -1;
              }

              if (aSequence === null && bSequence !== null) {
                return 1;
              }

              if (a.id < b.id) return -1;
              if (a.id > b.id) return 1;

              return 0;
            });

            setResult({
              conversation: conversation,
              messages: messages
            });
          }

          requestResult(
            transaction.objectStore('conversations').get(
              conversationId
            ),
            function (record) {
              conversation = record || null;
              finishIfReady();
            },
            fail
          );

          requestResult(
            transaction
              .objectStore('messages')
              .index('conversationId')
              .getAll(
                host.IDBKeyRange.only(conversationId)
              ),
            function (records) {
              messages = records;
              finishIfReady();
            },
            fail
          );
        }
      );
    }
    

function replaceAll(conversations, messages, metadata) {
      var safeConversations = conversations;
      var safeMessages = messages;
      var safeMetadata = metadata === undefined
        ? null
        : metadata;

      if (schemaV3Validation) {
        var integrity = Gregoir.archiveIntegrity;

        if (
          !integrity ||
          typeof integrity.canonicalize !== 'function'
        ) {
          return Promise.reject(
            new Error('Archive canonicalization is unavailable')
          );
        }

        try {
          safeConversations = JSON.parse(
            integrity.canonicalize(conversations)
          );

          safeMessages = JSON.parse(
            integrity.canonicalize(messages)
          );

          safeMetadata = JSON.parse(
            integrity.canonicalize(safeMetadata)
          );
        } catch (error) {
          return Promise.reject(error);
        }
      }

      if (!validCandidateCollections(safeConversations, safeMessages)) {
        return Promise.reject(
          new TypeError('Invalid archive collections')
        );
      }

      if (
        safeMetadata !== null &&
        !isPlainObject(safeMetadata)
      ) {
        return Promise.reject(
          new TypeError('Invalid archive metadata')
        );
      }

      return transact(
        ['conversations', 'messages', 'metadata'],
        'readwrite',
        function (transaction, setResult) {
          var conversationStore =
            transaction.objectStore('conversations');

          var messageStore =
            transaction.objectStore('messages');

          var metadataStore =
            transaction.objectStore('metadata');

          metadataStore.clear();
          conversationStore.clear();
          messageStore.clear();

          safeConversations.forEach(function (record) {
            conversationStore.put(record);
          });

          safeMessages.forEach(function (record) {
            messageStore.put(record);
          });

          if (safeMetadata === null) {
            metadataStore.delete('archive');
          } else {
            metadataStore.put({
              key: 'archive',
              value: safeMetadata
            });
          }

          setResult({
            conversations: safeConversations.length,
            messages: safeMessages.length
          });
        }
      );
    }


    function importSnapshot(conversations, messages, metadata) {
      var safeConversations = conversations;
      var safeMessages = messages;
      var safeMetadata = metadata;

      if (schemaV3Validation) {
        var integrity = Gregoir.archiveIntegrity;

        if (
          !integrity ||
          typeof integrity.canonicalize !== 'function'
        ) {
          return Promise.reject(
            new Error('Archive canonicalization is unavailable')
          );
        }

        try {
          safeConversations = JSON.parse(
            integrity.canonicalize(conversations)
          );

          safeMessages = JSON.parse(
            integrity.canonicalize(messages)
          );

          safeMetadata = JSON.parse(
            integrity.canonicalize(metadata)
          );
        } catch (error) {
          return Promise.reject(error);
        }
      }

      if (
        !validCandidateCollections(
          safeConversations,
          safeMessages
        )
      ) {
        return Promise.reject(
          new TypeError('Invalid archive snapshot collections')
        );
      }

      if (!isPlainObject(safeMetadata)) {
        return Promise.reject(
          new TypeError('Archive snapshot metadata is required')
        );
      }

      return transact(
        ['conversations', 'messages', 'metadata'],
        'readwrite',
        function (transaction, setResult, fail) {
          var existingConversations = null;
          var existingMessages = null;
          var existingMetadata = null;

          function importIfEmpty() {
            if (
              existingConversations === null ||
              existingMessages === null ||
              existingMetadata === null
            ) {
              return;
            }

            if (
              existingConversations.length !== 0 ||
              existingMessages.length !== 0 ||
              existingMetadata.length !== 0
            ) {
              setResult({
                ok: false,
                imported: false,
                reason: 'destination-not-empty'
              });
              return;
            }

            try {
              var conversationStore =
                transaction.objectStore('conversations');

              var messageStore =
                transaction.objectStore('messages');

              var metadataStore =
                transaction.objectStore('metadata');

              safeConversations.forEach(function (record) {
                conversationStore.add(record);
              });

              safeMessages.forEach(function (record) {
                messageStore.add(record);
              });

              metadataStore.add({
                key: 'archive',
                value: safeMetadata
              });

              setResult({
                ok: true,
                imported: true,
                conversationCount: safeConversations.length,
                messageCount: safeMessages.length
              });
            } catch (error) {
              fail(error);
            }
          }

          requestResult(
            transaction.objectStore('conversations').getAll(),
            function (records) {
              existingConversations = records;
              importIfEmpty();
            },
            fail
          );

          requestResult(
            transaction.objectStore('messages').getAll(),
            function (records) {
              existingMessages = records;
              importIfEmpty();
            },
            fail
          );

          requestResult(
            transaction.objectStore('metadata').getAll(),
            function (records) {
              existingMetadata = records;
              importIfEmpty();
            },
            fail
          );
        }
      );
    }
    
    function putConversation(record) {
      if (schemaV3Validation) {
        try {
          record = snapshotSchemaV3Value(record);
        } catch (error) {
          return Promise.reject(error);
        }
      }

      if (!validRecord(record)) {
        return Promise.reject(
          new TypeError('Invalid conversation record')
        );
      }

      if (schemaV3Validation) {
        return transact(
          ['conversations', 'messages'],
          'readwrite',
          function (transaction, setResult, fail) {
            readCollections(
              transaction,
              function (existingConversations, existingMessages) {
                try {
                  var nextConversations =
                    existingConversations.filter(function (item) {
                      return item.id !== record.id;
                    });

                  nextConversations.push(record);

                  if (
                    !validCandidateCollections(
                      nextConversations,
                      existingMessages
                    )
                  ) {
                    fail(new TypeError(
                      'Conversation would invalidate the schema-v3 archive'
                    ));
                    return;
                  }

                  transaction.objectStore('conversations').put(record);

                  setResult({
                    ok: true,
                    id: record.id
                  });
                } catch (error) {
                  fail(error);
                }
              },
              fail
            );
          }
        );
      }

      return transact(
        ['conversations'],
        'readwrite',
        function (transaction, setResult) {
          transaction.objectStore('conversations').put(record);
          setResult({ ok: true, id: record.id });
        }
      );
    }

    function putMessage(record) {
      if (schemaV3Validation) {
        try {
          record = snapshotSchemaV3Value(record);
        } catch (error) {
          return Promise.reject(error);
        }
      }

      if (
        !validRecord(record) ||
        !validIdentifier(record.conversationId)
      ) {
        return Promise.reject(
          new TypeError('Invalid message record')
        );
      }

      if (schemaV3Validation) {
        return transact(
          ['conversations', 'messages'],
          'readwrite',
          function (transaction, setResult, fail) {
            readCollections(
              transaction,
              function (existingConversations, existingMessages) {
                try {
                  var existingMessage = existingMessages.find(
                    function (item) {
                      return item.id === record.id;
                    }
                  );

                  if (
                    existingMessage &&
                    existingMessage.conversationId !==
                      record.conversationId
                  ) {
                    fail(new Error(
                      'Message ID already belongs to another conversation'
                    ));
                    return;
                  }

                  var nextMessages = existingMessages.filter(
                    function (item) {
                      return item.id !== record.id;
                    }
                  );

                  nextMessages.push(record);

                  if (
                    !validCandidateCollections(
                      existingConversations,
                      nextMessages
                    )
                  ) {
                    fail(new TypeError(
                      'Message would invalidate the schema-v3 archive'
                    ));
                    return;
                  }

                  transaction.objectStore('messages').put(record);

                  setResult({
                    ok: true,
                    id: record.id
                  });
                } catch (error) {
                  fail(error);
                }
              },
              fail
            );
          }
        );
      }
      
      return transact(
        ['conversations', 'messages'],
        'readwrite',
        function (transaction, setResult, fail) {
          var conversations =
            transaction.objectStore('conversations');

          var messages =
            transaction.objectStore('messages');

          var conversationChecked = false;
          var messageChecked = false;
          var conversationExists = false;
          var existingMessage = null;
          var writeStarted = false;

          function saveIfReady() {
            if (
              writeStarted ||
              !conversationChecked ||
              !messageChecked
            ) {
              return;
            }

            writeStarted = true;

            if (!conversationExists) {
              fail(
                new Error(
                  'Message cannot be saved without an existing conversation'
                )
              );
              return;
            }

            if (
              existingMessage &&
              existingMessage.conversationId !== record.conversationId
            ) {
              fail(
                new Error(
                  'Message ID already belongs to another conversation'
                )
              );
              return;
            }

            try {
              messages.put(record);

              setResult({
                ok: true,
                id: record.id
              });
            } catch (error) {
              fail(error);
            }
          }

          requestResult(
            conversations.get(record.conversationId),
            function (conversation) {
              conversationExists = !!conversation;
              conversationChecked = true;
              saveIfReady();
            },
            fail
          );

          requestResult(
            messages.get(record.id),
            function (message) {
              existingMessage = message || null;
              messageChecked = true;
              saveIfReady();
            },
            fail
          );
        }
      );
    }

    function getMetadata() {
      return getMetadataRecord('archive');
    }

    function getMetadataRecord(key) {
      if (!validIdentifier(key)) {
        return Promise.reject(
          new TypeError('A metadata key is required')
        );
      }

      return transact(
        ['metadata'],
        'readonly',
        function (transaction, setResult, fail) {
          requestResult(
            transaction.objectStore('metadata').get(key),
            function (record) {
              setResult(record ? record.value : null);
            },
            fail
          );
        }
      );
    }

    function putMetadataRecord(key, value) {
      if (schemaV3Validation) {
        try {
          value = snapshotSchemaV3Value(value);
        } catch (error) {
          return Promise.reject(error);
        }
      }

      if (
        !validIdentifier(key) ||
        key === 'archive' ||
        key === 'runtime' ||
        !isPlainObject(value)
      ) {
        return Promise.reject(
          new TypeError('Invalid or reserved archive metadata record')
        );
      }

      return transact(
        ['metadata'],
        'readwrite',
        function (transaction, setResult) {
          transaction.objectStore('metadata').put({
            key: key,
            value: value
          });

          setResult({
            ok: true,
            key: key
          });
        }
      );
    }

    function deleteMetadataRecord(key) {
      if (
        !validIdentifier(key) ||
        key === 'archive' ||
        key === 'runtime'
      ) {
        return Promise.reject(
          new TypeError('Invalid or reserved archive metadata key')
        );
      }

      return transact(
        ['metadata'],
        'readwrite',
        function (transaction, setResult) {
          transaction.objectStore('metadata').delete(key);

          setResult({
            ok: true,
            key: key
          });
        }
      );
    }

    function loadState() {
      return transact(
        ['conversations', 'messages', 'metadata'],
        'readonly',
        function (transaction, setResult, fail) {
          var conversations = null;
          var messages = null;
          var metadata = null;

          function finishIfReady() {
            if (
              conversations === null ||
              messages === null ||
              metadata === null
            ) {
              return;
            }

            if (
              !Array.isArray(conversations) ||
              !Array.isArray(messages) ||
              !Array.isArray(metadata) ||
              !metadata.every(function (record) {
                return isPlainObject(record) &&
                  validIdentifier(record.key) &&
                  isPlainObject(record.value);
              })
            ) {
              fail(
                new TypeError('Archive repository returned invalid state')
              );
              return;
            }

            if (
              schemaV3Validation &&
              !validCandidateCollections(conversations, messages)
            ) {
              fail(
                new TypeError('Archive repository state failed schema-v3 validation')
              );
              return;
            }

            setResult({
              conversations: conversations,
              messages: messages,
              metadata: metadata
            });
          }

          requestResult(
            transaction.objectStore('conversations').getAll(),
            function (records) {
              conversations = records;
              finishIfReady();
            },
            fail
          );

          requestResult(
            transaction.objectStore('messages').getAll(),
            function (records) {
              messages = records;
              finishIfReady();
            },
            fail
          );

          requestResult(
            transaction.objectStore('metadata').getAll(),
            function (records) {
              metadata = records;
              finishIfReady();
            },
            fail
          );
        }
      );
    }

    function commitRuntimeState(
      expectedRevision,
      conversations,
      messages,
      runtimeMetadata
    ) {
      if (
        (
          expectedRevision !== null &&
          (
            typeof expectedRevision !== 'number' ||
            !isFinite(expectedRevision) ||
            Math.floor(expectedRevision) !== expectedRevision ||
            expectedRevision < 0
          )
        ) ||
        !validCandidateCollections(conversations, messages) ||
        !isPlainObject(runtimeMetadata)
      ) {
        return Promise.reject(
          new TypeError('Invalid runtime commit arguments')
        );
      }
    
      var validation = Gregoir.archiveValidation;
      var integrity = Gregoir.archiveIntegrity;
    
      if (
        !validation ||
        typeof validation.validDatasetId !== 'function' ||
        typeof validation.validMigrationProof !== 'function' ||
        !integrity ||
        typeof integrity.verify !== 'function' ||
        typeof integrity.canonicalize !== 'function'
      ) {
        return Promise.reject(
          new Error('Runtime integrity dependencies are unavailable')
        );
      }
    
      var nextRevision = expectedRevision === null
        ? 0
        : expectedRevision + 1;
    
      if (
        runtimeMetadata.formatVersion !== 1 ||
        !validation.validDatasetId(runtimeMetadata.datasetId) ||
        !validation.validMigrationProof(
          runtimeMetadata.migrationProof
        ) ||
        runtimeMetadata.migrationProof.datasetId !==
          runtimeMetadata.datasetId ||
        runtimeMetadata.revision !== nextRevision ||
        runtimeMetadata.conversationCount !== conversations.length ||
        runtimeMetadata.messageCount !== messages.length ||
        runtimeMetadata.digestAlgorithm !== 'sha512' ||
        typeof runtimeMetadata.digest !== 'string' ||
        !/^[0-9a-f]{128}$/i.test(runtimeMetadata.digest) ||
        !Array.isArray(runtimeMetadata.conversationOrder) ||
        !Array.isArray(runtimeMetadata.messageOrder) ||
        runtimeMetadata.conversationOrder.length !== conversations.length ||
        runtimeMetadata.messageOrder.length !== messages.length
      ) {
        return Promise.reject(
          new TypeError('Invalid runtime integrity metadata')
        );
      }
    
      for (var i = 0; i < conversations.length; i++) {
        if (
          runtimeMetadata.conversationOrder[i] !==
          conversations[i].id
        ) {
          return Promise.reject(
            new TypeError('Runtime conversation order does not match')
          );
        }
      }
    
      for (var j = 0; j < messages.length; j++) {
        if (
          runtimeMetadata.messageOrder[j] !== messages[j].id
        ) {
          return Promise.reject(
            new TypeError('Runtime message order does not match')
          );
        }
      }
    
      var safeConversations;
      var safeMessages;
      var safeMetadata;
    
      try {
        safeConversations = JSON.parse(
          integrity.canonicalize(conversations)
        );
    
        safeMessages = JSON.parse(
          integrity.canonicalize(messages)
        );
    
        safeMetadata = JSON.parse(
          integrity.canonicalize(runtimeMetadata)
        );
      } catch (error) {
        return Promise.reject(error);
      }
    
      var initialSourceCanonicalJSON = null;

      var payload = {
        formatVersion: safeMetadata.formatVersion,
        datasetId: safeMetadata.datasetId,
        revision: safeMetadata.revision,
        conversationOrder: safeMetadata.conversationOrder,
        messageOrder: safeMetadata.messageOrder,
        migrationProof: safeMetadata.migrationProof,
        conversations: safeConversations,
        messages: safeMessages
      };
    
      return integrity.verify(
        payload,
        'sha512',
        safeMetadata.digest
      ).then(function (digestMatches) {
        if (!digestMatches) {
          throw new Error('Runtime integrity digest does not match');
        }

        return loadState().then(function (currentState) {
          var archiveRecords = currentState.metadata.filter(
            function (record) {
              return record.key === 'archive';
            }
          );

          if (archiveRecords.length !== 1) {
            throw new Error(
              'Migration proof is missing or duplicated'
            );
          }

          var storedProof = archiveRecords[0].value;

          if (
            !validation.validMigrationProof(storedProof) ||
            integrity.canonicalize(storedProof) !==
              integrity.canonicalize(safeMetadata.migrationProof)
          ) {
            throw new Error(
              'Stored migration proof does not match runtime metadata'
            );
          }

          if (expectedRevision !== null) {
            return true;
          }

          var sourceConversations = orderedRecordsByManifest(
            safeConversations,
            storedProof.conversationOrder
          );

          var sourceMessages = orderedRecordsByManifest(
            safeMessages,
            storedProof.messageOrder
          );

          if (
            sourceConversations === null ||
            sourceMessages === null
          ) {
            throw new Error(
              'Migration proof source manifests do not match imported data'
            );
          }

          var sourcePayload = {
            datasetId: storedProof.datasetId,
            conversations: sourceConversations,
            messages: sourceMessages
          };

          initialSourceCanonicalJSON =
            integrity.canonicalize(sourcePayload);

          return integrity.verify(
            sourcePayload,
            'sha256',
            storedProof.digest
          ).then(function (sourceMatches) {
            if (!sourceMatches) {
              throw new Error(
                'Original migration source digest does not match'
              );
            }

            return true;
          });
        });
      }).then(function () {
        return transact(
          ['conversations', 'messages', 'metadata'],
          'readwrite',
          function (transaction, setResult, fail) {
            var metadataStore =
              transaction.objectStore('metadata');

            var runtimeRecord = undefined;
            var archiveRecord = undefined;
            var storedConversations = undefined;
            var storedMessages = undefined;

            function commitIfReady() {
              if (
                runtimeRecord === undefined ||
                archiveRecord === undefined ||
                (
                  expectedRevision === null &&
                  (
                    storedConversations === undefined ||
                    storedMessages === undefined
                  )
                )
              ) {
                return;
              }

              if (
                !archiveRecord ||
                !validation.validMigrationProof(archiveRecord.value)
              ) {
                fail(new Error(
                  'Migration proof is required before runtime commits'
                ));
                return;
              }

              try {
                if (
                  integrity.canonicalize(archiveRecord.value) !==
                  integrity.canonicalize(safeMetadata.migrationProof)
                ) {
                  fail(new Error(
                    'Stored migration proof changed before runtime commit'
                  ));
                  return;
                }
              } catch (error) {
                fail(error);
                return;
              }

              if (expectedRevision === null) {
                var orderedStoredConversations =
                  orderedRecordsByManifest(
                    storedConversations,
                    archiveRecord.value.conversationOrder
                  );

                var orderedStoredMessages =
                  orderedRecordsByManifest(
                    storedMessages,
                    archiveRecord.value.messageOrder
                  );

                if (
                  orderedStoredConversations === null ||
                  orderedStoredMessages === null
                ) {
                  fail(new Error(
                    'Imported source archive changed before runtime activation'
                  ));
                  return;
                }

                try {
                  var currentSourceCanonicalJSON =
                    integrity.canonicalize({
                      datasetId: archiveRecord.value.datasetId,
                      conversations: orderedStoredConversations,
                      messages: orderedStoredMessages
                    });

                  if (
                    currentSourceCanonicalJSON !==
                    initialSourceCanonicalJSON
                  ) {
                    fail(new Error(
                      'Imported source archive changed before runtime activation'
                    ));
                    return;
                  }
                } catch (error) {
                  fail(error);
                  return;
                }

                if (runtimeRecord !== null) {
                  fail(new Error(
                    'Runtime revision conflict'
                  ));
                  return;
                }
              } else {
                if (
                  !runtimeRecord ||
                  !isPlainObject(runtimeRecord.value) ||
                  runtimeRecord.value.revision !== expectedRevision ||
                  runtimeRecord.value.datasetId !==
                    safeMetadata.datasetId
                ) {
                  fail(new Error(
                    'Runtime revision conflict'
                  ));
                  return;
                }
              }

              try {
                var conversationStore =
                  transaction.objectStore('conversations');

                var messageStore =
                  transaction.objectStore('messages');

                conversationStore.clear();
                messageStore.clear();

                safeConversations.forEach(function (record) {
                  conversationStore.put(record);
                });

                safeMessages.forEach(function (record) {
                  messageStore.put(record);
                });

                metadataStore.put({
                  key: 'runtime',
                  value: safeMetadata
                });

                setResult({
                  ok: true,
                  datasetId: safeMetadata.datasetId,
                  revision: safeMetadata.revision,
                  conversationCount: safeMetadata.conversationCount,
                  messageCount: safeMetadata.messageCount
                });
              } catch (error) {
                fail(error);
              }
            }

            requestResult(
              metadataStore.get('runtime'),
              function (record) {
                runtimeRecord = record || null;
                commitIfReady();
              },
              fail
            );

            requestResult(
              metadataStore.get('archive'),
              function (record) {
                archiveRecord = record || null;
                commitIfReady();
              },
              fail
            );

            if (expectedRevision === null) {
              requestResult(
                transaction.objectStore('conversations').getAll(),
                function (records) {
                  storedConversations = records;
                  commitIfReady();
                },
                fail
              );

              requestResult(
                transaction.objectStore('messages').getAll(),
                function (records) {
                  storedMessages = records;
                  commitIfReady();
                },
                fail
              );
            }
          },
          true
        );
      });
    }
    function loadRuntimeState() {
      return loadState().then(function (state) {
        var runtimeRecords = state.metadata.filter(
          function (record) {
            return record.key === 'runtime';
          }
        );

        var archiveRecords = state.metadata.filter(
          function (record) {
            return record.key === 'archive';
          }
        );

        if (runtimeRecords.length === 0) {
          return {
            ok: false,
            reason: 'runtime-not-activated'
          };
        }

        if (
          runtimeRecords.length !== 1 ||
          archiveRecords.length !== 1
        ) {
          throw new Error(
            'Runtime or migration metadata is missing or duplicated'
          );
        }

        var runtimeMetadata = runtimeRecords[0].value;
        var archiveMetadata = archiveRecords[0].value;
        var validation = Gregoir.archiveValidation;
        var integrity = Gregoir.archiveIntegrity;

        if (
          !validation ||
          typeof validation.validDatasetId !== 'function' ||
          typeof validation.validMigrationProof !== 'function' ||
          !integrity ||
          typeof integrity.verify !== 'function' ||
          typeof integrity.canonicalize !== 'function'
        ) {
          throw new Error(
            'Runtime integrity dependencies are unavailable'
          );
        }

        if (
          !isPlainObject(runtimeMetadata) ||
          !isPlainObject(archiveMetadata) ||
          runtimeMetadata.formatVersion !== 1 ||
          !validation.validDatasetId(runtimeMetadata.datasetId) ||
          runtimeMetadata.revision < 0 ||
          typeof runtimeMetadata.revision !== 'number' ||
          !isFinite(runtimeMetadata.revision) ||
          Math.floor(runtimeMetadata.revision) !==
            runtimeMetadata.revision ||
          runtimeMetadata.digestAlgorithm !== 'sha512' ||
          typeof runtimeMetadata.digest !== 'string' ||
          !/^[0-9a-f]{128}$/i.test(runtimeMetadata.digest) ||
          runtimeMetadata.conversationCount !==
            state.conversations.length ||
          runtimeMetadata.messageCount !==
            state.messages.length ||
          !Array.isArray(runtimeMetadata.conversationOrder) ||
          !Array.isArray(runtimeMetadata.messageOrder) ||
          runtimeMetadata.conversationOrder.length !==
            state.conversations.length ||
          runtimeMetadata.messageOrder.length !==
            state.messages.length ||
          !validation.validMigrationProof(archiveMetadata) ||
          archiveMetadata.datasetId !== runtimeMetadata.datasetId ||
          !validation.validMigrationProof(
            runtimeMetadata.migrationProof
          ) ||
          runtimeMetadata.migrationProof.datasetId !==
            runtimeMetadata.datasetId ||
          integrity.canonicalize(archiveMetadata) !==
            integrity.canonicalize(runtimeMetadata.migrationProof)
        ) {
          throw new Error(
            'Invalid runtime integrity metadata'
          );
        }

        if (
          !validCandidateCollections(
            state.conversations,
            state.messages
          )
        ) {
          throw new Error(
            'Runtime archive collections failed validation'
          );
        }

        for (
          var i = 0;
          i < state.conversations.length;
          i++
        ) {
          if (
            runtimeMetadata.conversationOrder[i] !==
            state.conversations[i].id
          ) {
            throw new Error(
              'Runtime conversation order does not match'
            );
          }
        }

        for (
          var j = 0;
          j < state.messages.length;
          j++
        ) {
          if (
            runtimeMetadata.messageOrder[j] !==
            state.messages[j].id
          ) {
            throw new Error(
              'Runtime message order does not match'
            );
          }
        }

        var payload = {
          formatVersion: runtimeMetadata.formatVersion,
          datasetId: runtimeMetadata.datasetId,
          revision: runtimeMetadata.revision,
          conversationOrder: runtimeMetadata.conversationOrder,
          messageOrder: runtimeMetadata.messageOrder,
          migrationProof: runtimeMetadata.migrationProof,
          conversations: state.conversations,
          messages: state.messages
        };

        return integrity.verify(
          payload,
          'sha512',
          runtimeMetadata.digest
        ).then(function (digestMatches) {
          if (!digestMatches) {
            throw new Error(
              'Runtime integrity digest does not match'
            );
          }

          return {
            ok: true,
            datasetId: runtimeMetadata.datasetId,
            revision: runtimeMetadata.revision,
            conversations: state.conversations,
            messages: state.messages,
            runtimeMetadata: runtimeMetadata,
            migrationMetadata: archiveMetadata
          };
        });
      });
    }

    function replaceConversation(conversation, replacementMessages) {
      if (schemaV3Validation) {
        try {
          conversation = snapshotSchemaV3Value(conversation);
          replacementMessages =
            snapshotSchemaV3Value(replacementMessages);
        } catch (error) {
          return Promise.reject(error);
        }
      }

      if (
        !validRecord(conversation) ||
        !validCollections([conversation], replacementMessages)
      ) {
        return Promise.reject(
          new TypeError('Invalid conversation replacement')
        );
      }

      if (schemaV3Validation) {
        return transact(
          ['conversations', 'messages'],
          'readwrite',
          function (transaction, setResult, fail) {
            readCollections(
              transaction,
              function (existingConversations, existingMessages) {
                try {
                  var existingConversation =
                    existingConversations.some(function (item) {
                      return item.id === conversation.id;
                    });

                  var nextConversations =
                    existingConversations.filter(function (item) {
                      return item.id !== conversation.id;
                    });

                  nextConversations.push(conversation);

                  var nextMessages =
                    existingMessages.filter(function (item) {
                      return item.conversationId !== conversation.id;
                    });

                  replacementMessages.forEach(function (item) {
                    nextMessages.push(item);
                  });

                  if (
                    !validCandidateCollections(
                      nextConversations,
                      nextMessages
                    )
                  ) {
                    fail(new TypeError(
                      'Conversation replacement would invalidate the schema-v3 archive'
                    ));
                    return;
                  }

                  var messageStore =
                    transaction.objectStore('messages');

                  existingMessages.forEach(function (item) {
                    if (item.conversationId === conversation.id) {
                      messageStore.delete(item.id);
                    }
                  });

                  transaction.objectStore('conversations')
                    .put(conversation);

                  replacementMessages.forEach(function (item) {
                    messageStore.put(item);
                  });

                  setResult({
                    ok: true,
                    id: conversation.id,
                    conversationCreated: !existingConversation,
                    messagesReplaced: existingMessages.filter(
                      function (item) {
                        return item.conversationId === conversation.id;
                      }
                    ).length,
                    messagesSaved: replacementMessages.length
                  });
                } catch (error) {
                  fail(error);
                }
              },
              fail
            );
          }
        );
      }
      
      return transact(
        ['conversations', 'messages'],
        'readwrite',
        function (transaction, setResult, fail) {
          var conversationStore =
            transaction.objectStore('conversations');

          var messageStore =
            transaction.objectStore('messages');

          var existingConversation = false;
          var conversationChecked = false;
          var oldMessageIds = [];
          var messageScanComplete = false;
          var checksRemaining = replacementMessages.length;
          var conflict = false;
          var replacementStarted = false;

          function commitReplacement() {
            if (replacementStarted) return;
            replacementStarted = true;

            if (conflict) {
              fail(
                new Error(
                  'A replacement message ID already belongs to another conversation'
                )
              );
              return;
            }

            try {
              oldMessageIds.forEach(function (id) {
                messageStore.delete(id);
              });

              conversationStore.put(conversation);

              replacementMessages.forEach(function (record) {
                messageStore.put(record);
              });

              setResult({
                ok: true,
                id: conversation.id,
                conversationCreated: !existingConversation,
                messagesReplaced: oldMessageIds.length,
                messagesSaved: replacementMessages.length
              });
            } catch (error) {
              fail(error);
            }
          }

          function checkReady() {
            if (
              !conversationChecked ||
              !messageScanComplete
            ) {
              return;
            }

            if (checksRemaining === 0) {
              commitReplacement();
            }
          }

          requestResult(
            conversationStore.get(conversation.id),
            function (record) {
              existingConversation = !!record;
              conversationChecked = true;
              checkReady();
            },
            fail
          );

          var cursorRequest = messageStore
            .index('conversationId')
            .openCursor(
              host.IDBKeyRange.only(conversation.id)
            );

          cursorRequest.onsuccess = function () {
            var cursor = cursorRequest.result;

            if (!cursor) {
              messageScanComplete = true;
              checkReady();
              return;
            }

            oldMessageIds.push(cursor.primaryKey);
            cursor.continue();
          };

          cursorRequest.onerror = function () {
            fail(
              cursorRequest.error ||
              new Error('Existing conversation messages could not be read')
            );
          };

          replacementMessages.forEach(function (record) {
            var request = messageStore.get(record.id);

            request.onsuccess = function () {
              if (
                request.result &&
                request.result.conversationId !== conversation.id
              ) {
                conflict = true;
              }

              checksRemaining--;
              checkReady();
            };

            request.onerror = function () {
              fail(
                request.error ||
                new Error('Replacement message identity could not be checked')
              );
            };
          });
        }
      );
    }

    function deleteConversation(conversationId) {
      if (!validIdentifier(conversationId)) {
        return Promise.reject(
          new TypeError('A conversation ID is required')
        );
      }

      return transact(
        ['conversations', 'messages'],
        'readwrite',
        function (transaction, setResult, fail) {
          var conversations =
            transaction.objectStore('conversations');

          var messages =
            transaction.objectStore('messages');

          var conversationChecked = false;
          var conversationDeleted = false;
          var messagesDeleted = 0;
          var messageScanComplete = false;
          var resultSet = false;

          function finishIfReady() {
            if (
              resultSet ||
              !conversationChecked ||
              !messageScanComplete
            ) {
              return;
            }

            resultSet = true;

            setResult({
              ok: true,
              id: conversationId,
              conversationDeleted: conversationDeleted,
              messagesDeleted: messagesDeleted
            });
          }

          requestResult(
            conversations.get(conversationId),
            function (record) {
              conversationDeleted = !!record;

              conversations.delete(conversationId);

              conversationChecked = true;
              finishIfReady();
            },
            fail
          );

          var request = messages
            .index('conversationId')
            .openCursor(
              host.IDBKeyRange.only(conversationId)
            );

          request.onsuccess = function () {
            var cursor = request.result;

            if (!cursor) {
              messageScanComplete = true;
              finishIfReady();
              return;
            }

            var deleteRequest = cursor.delete();

            deleteRequest.onsuccess = function () {
              messagesDeleted++;
              cursor.continue();
            };

            deleteRequest.onerror = function () {
              fail(
                deleteRequest.error ||
                new Error('Archive message could not be deleted')
              );
            };
          };

          request.onerror = function () {
            fail(
              request.error ||
              new Error('Conversation messages could not be deleted')
            );
          };
        }
      );
    }

    function destroy() {
      var closePromise = databasePromise
        ? databasePromise.then(
          function (database) {
            database.close();
            databasePromise = null;
          },
          function () {
            databasePromise = null;
          }
        )
        : Promise.resolve();

      return closePromise.then(function () {
        return new Promise(function (resolve, reject) {
          if (
            !host.indexedDB ||
            typeof host.indexedDB.deleteDatabase !== 'function'
          ) {
            reject(
              new Error('IndexedDB database deletion is unavailable')
            );
            return;
          }

          var request;

          try {
            request = host.indexedDB.deleteDatabase(databaseName);
          } catch (error) {
            reject(error);
            return;
          }

          request.onsuccess = function () {
            resolve({
              ok: true,
              deleted: true
            });
          };

          request.onerror = function () {
            reject(
              request.error ||
              new Error('Temporary archive database could not be deleted')
            );
          };

          request.onblocked = function () {
            reject(
              new Error('Temporary archive database deletion was blocked')
            );
          };
        });
      });
    }

    return {
      loadAll: loadAll,
      loadState: loadState,
      loadRuntimeState: loadRuntimeState,
      commitRuntimeState: commitRuntimeState,
      loadConversation: loadConversation,
      replaceAll: replaceAll,
      importSnapshot: importSnapshot,
      putConversation: putConversation,
      putMessage: putMessage,
      replaceConversation: replaceConversation,
      getMetadata: getMetadata,
      getMetadataRecord: getMetadataRecord,
      putMetadataRecord: putMetadataRecord,
      deleteMetadataRecord: deleteMetadataRecord,
      deleteConversation: deleteConversation,
      destroy: destroy
    };
  }

  return {
    create: create
  };
})();