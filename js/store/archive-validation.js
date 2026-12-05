
var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.archiveValidation = (function () {
  function validMemoryCollections(value, requireAll) {
    var names = [
      'conversations',
      'messages',
      'memories',
      'memorySources',
      'memoryRelations'
    ];

    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }

    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var present = Object.prototype.hasOwnProperty.call(value, name);

      if (!present) {
        if (requireAll) return false;
        continue;
      }

      if (!Array.isArray(value[name]) || value[name].length !== 0) {
        return false;
      }
    }

    return true;
  }
  
  function validArchiveTimestamp(value, requireUtc) {
    if (typeof value !== 'string' || !value) return false;

    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
      isNaN(Date.parse(value))
    ) {
      return false;
    }

    return !requireUtc || /Z$/.test(value);
  }

  function validDatasetId(value) {
    return (
      typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
    );
  }

  function validArchiveNullableString(value) {
    return value === null || typeof value === 'string';
  }

  function validArchiveOrigin(value, conversationOrigin) {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      (
        value.type !== 'mopapa_native' &&
        value.type !== 'user_supplied'
      )
    ) {
      return false;
    }

    if (conversationOrigin) {
      return (
        (
          !Object.prototype.hasOwnProperty.call(value, 'sourceId') ||
          validArchiveNullableString(value.sourceId)
        ) &&
        (
          !Object.prototype.hasOwnProperty.call(value, 'label') ||
          (
            validArchiveNullableString(value.label) &&
            (value.label === null || value.label.length <= 100)
          )
        )
      );
    }

    return (
      Object.prototype.hasOwnProperty.call(value, 'sourceConversationId') &&
      validArchiveNullableString(value.sourceConversationId) &&
      Object.prototype.hasOwnProperty.call(value, 'sourceMessageId') &&
      validArchiveNullableString(value.sourceMessageId)
    );
  }

  function createDatasetId() {
    var cryptoApi = window.crypto;

    if (
      !cryptoApi ||
      typeof cryptoApi.getRandomValues !== 'function' ||
      typeof Uint8Array !== 'function'
    ) {
      return null;
    }

    try {
      var bytes = new Uint8Array(16);
      cryptoApi.getRandomValues(bytes);

      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;

      var hex = [];

      for (var i = 0; i < bytes.length; i++) {
        hex.push(('0' + bytes[i].toString(16)).slice(-2));
      }

      var value = hex.join('');

      return (
        value.slice(0, 8) + '-' +
        value.slice(8, 12) + '-' +
        value.slice(12, 16) + '-' +
        value.slice(16, 20) + '-' +
        value.slice(20)
      );
    } catch (e) {
      return null;
    }
  }
  
  return {
    validMemoryCollections: validMemoryCollections,
    validArchiveTimestamp: validArchiveTimestamp,
    validDatasetId: validDatasetId,
    validArchiveNullableString: validArchiveNullableString,
    validArchiveOrigin: validArchiveOrigin,
    createDatasetId: createDatasetId
  };
})();
