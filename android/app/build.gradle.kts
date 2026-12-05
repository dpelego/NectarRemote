plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Version code = GitHub Actions run number, so every (signed) build installs over the last one.
val runNumber = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "com.dpelego.bedremote"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.dpelego.bedremote"
        minSdk = 31          // Android 12: Material You colors, new Bluetooth permissions, sized widgets
        targetSdk = 35
        versionCode = runNumber
        versionName = "1.0.$runNumber"
    }

    // The signing key comes from GitHub secrets (KEYSTORE_BASE64 / KEYSTORE_PASSWORD), never from the repo.
    // Same key every build = each new APK installs over the old one. Without the secrets the build
    // still works but uses a throwaway debug key (fine for checking that it compiles).
    val ksPath = System.getenv("KEYSTORE_PATH")
    val ksPass = System.getenv("KEYSTORE_PASSWORD")
    val hasKey = !ksPath.isNullOrBlank() && !ksPass.isNullOrBlank() && file(ksPath).exists()
    signingConfigs {
        if (hasKey) create("release") {
            storeFile = file(ksPath!!)
            storePassword = ksPass
            keyAlias = "bedremote"
            keyPassword = ksPass
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (hasKey) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    lint { abortOnError = false; checkReleaseBuilds = false }
}
