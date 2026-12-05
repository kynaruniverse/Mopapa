
var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.archiveValidation = (function () {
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

  return {
    validArchiveTimestamp: validArchiveTimestamp,
    validDatasetId: validDatasetId,
    validArchiveNullableString: validArchiveNullableString,
    validArchiveOrigin: validArchiveOrigin
  };
})();
