plugins {
    id("com.android.application")
}

android {
    namespace = "com.vaultclip.phone"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.vaultclip.phone"
        minSdk = 29
        targetSdk = 36
        versionCode = 1
        versionName = "2.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures { buildConfig = true }
    androidResources { localeFilters += listOf("en", "tr") }
    sourceSets["main"].assets.srcDir("../../fonts")
    lint { abortOnError = true }
}

dependencies {
    // Reads the code on the computer's screen without asking for the camera.
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")
}
