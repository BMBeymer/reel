const { withEntitlementsPlist } = require('expo/config-plugins');

/**
 * Asks for iCloud. The build service only turns the permission on with Apple when a
 * container is named, and the container is named after the app's own identifier.
 */
module.exports = (config) =>
  withEntitlementsPlist(config, (c) => {
    const id = c.ios?.bundleIdentifier;
    if (!id) return c;
    const container = `iCloud.${id}`;
    Object.assign(c.modResults, {
      'com.apple.developer.icloud-container-identifiers': [container],
      'com.apple.developer.ubiquity-container-identifiers': [container],
      'com.apple.developer.icloud-services': ['CloudDocuments'],
      'com.apple.developer.icloud-container-environment': 'Production',
      'com.apple.developer.ubiquity-kvstore-identifier': '$(TeamIdentifierPrefix)$(CFBundleIdentifier)',
    });
    return c;
  });
