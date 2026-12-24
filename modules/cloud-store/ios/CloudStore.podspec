Pod::Spec.new do |s|
  s.name           = 'CloudStore'
  s.version        = '1.0.0'
  s.summary        = 'Small values kept in the iCloud account of the person using the app'
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'Reel'
  s.homepage       = 'https://github.com/BMBeymer/reel'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/BMBeymer/reel.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
