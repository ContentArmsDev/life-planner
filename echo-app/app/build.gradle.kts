plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "dev.contentarms.clawdshow"
    compileSdk = 35
    defaultConfig {
        applicationId = "dev.contentarms.clawdshow"
        minSdk = 28
        // Android 11, which is what runs on the Echo Show.
        targetSdk = 30
        versionCode = 5
        versionName = "1.4"
        buildConfigField("String", "PAGE", "\"https://contentarmsdev.github.io/life-planner/echo.html\"")
        // The Echo Show's Android is 32-bit.
        ndk { abiFilters += "armeabi-v7a" }
    }
    buildFeatures { buildConfig = true }
    // The key stays out of the public repository. Without it, the app is signed with the debug key.
    val key = System.getenv("CLAWD_KEYSTORE")
    if (key != null) signingConfigs.create("clawd") {
        storeFile = file(key)
        storePassword = System.getenv("CLAWD_KEYSTORE_PASSWORD")
        keyAlias = "clawd"
        keyPassword = System.getenv("CLAWD_KEYSTORE_PASSWORD")
    }
    buildTypes {
        release { signingConfig = signingConfigs.getByName(if (key != null) "clawd" else "debug") }
    }
    androidResources { noCompress += listOf("onnx", "bin") }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    lint { disable += listOf("ExpiredTargetSdkVersion", "GradleDependency") }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.20.0")
    testImplementation("junit:junit:4.13.2")
    // The same models on an ordinary computer, to test the wake words.
    testImplementation("com.microsoft.onnxruntime:onnxruntime:1.20.0")
}
