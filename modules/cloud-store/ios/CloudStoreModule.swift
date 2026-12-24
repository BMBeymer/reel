import ExpoModulesCore
import Foundation

/// Apple's iCloud key-value store. iOS uploads and downloads it by itself.
public class CloudStoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CloudStore")

    // False when the app was built without the iCloud permission.
    Function("sync") { () -> Bool in
      return NSUbiquitousKeyValueStore.default.synchronize()
    }

    Function("keys") { () -> [String] in
      return Array(NSUbiquitousKeyValueStore.default.dictionaryRepresentation.keys)
    }

    Function("get") { (key: String) -> String? in
      return NSUbiquitousKeyValueStore.default.string(forKey: key)
    }

    Function("set") { (key: String, value: String) in
      NSUbiquitousKeyValueStore.default.set(value, forKey: key)
    }

    Function("remove") { (key: String) in
      NSUbiquitousKeyValueStore.default.removeObject(forKey: key)
    }
  }
}
