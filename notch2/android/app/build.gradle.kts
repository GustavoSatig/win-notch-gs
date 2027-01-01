import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "dev.gustavosatig.notch"
    compileSdk = 36

    defaultConfig {
        applicationId = "dev.gustavosatig.notch"
        minSdk = 31
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            // O R8 também tira o android.util.Log (proguard-rules.pro)
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }

    testOptions {
        unitTests.all {
            // O teste da ponte de verdade roda o server.js do repositório: mudou a ponte, o teste roda de novo
            it.systemProperty("notch.android", rootDir.absolutePath)
            it.inputs.dir(rootDir.resolve("../phone")).withPathSensitivity(PathSensitivity.RELATIVE)
            it.inputs.dir(rootDir.resolve("tools")).withPathSensitivity(PathSensitivity.RELATIVE)
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2026.06.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.core:core-ktx:1.17.0")
    // Lê o QR pelo Google Play Services, sem pedir a câmera
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")

    testImplementation("junit:junit:4.13.2")
    // O org.json do android.jar é só casca nos testes da JVM
    testImplementation("org.json:json:20251224")
}
