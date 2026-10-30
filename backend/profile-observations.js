function setProfileObservation(value, key, fieldValue) {
  const entries = String(value || '').split(' | ').filter(Boolean);
  let found = false;
  const updated = entries.flatMap(entry => {
    const separator = entry.indexOf(':');
    if (separator < 0 || entry.slice(0, separator).trim() !== key) return [entry];
    found = true;
    return fieldValue ? [`${key}: ${fieldValue}`] : [];
  });
  if (!found && fieldValue) updated.push(`${key}: ${fieldValue}`);
  return updated.join(' | ') || null;
}

function getProfileObservation(value, key) {
  const entry = String(value || '').split(' | ').find(item => {
    const separator = item.indexOf(':');
    return separator >= 0 && item.slice(0, separator).trim() === key;
  });
  if (!entry) return '';
  return entry.slice(entry.indexOf(':') + 1).trim();
}

module.exports = { getProfileObservation, setProfileObservation };
