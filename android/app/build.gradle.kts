import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// mesma versão do launcher do PC (package.json)
val pkg = JsonSlurper().parse(rootProject.file("../package.json")) as Map<*, *>
val ver = pkg["version"] as String
val (vMa, vMi, vPa) = ver.split(".").map { it.toInt() }

// chave de assinatura: vem dos segredos do GitHub (nunca fica no repositório)
val ksPath = System.getenv("LHDF_KEYSTORE")
val ksPass = System.getenv("LHDF_KEYSTORE_PASS")

android {
    namespace = "br.com.lhdf.launcher"
    compileSdk = 35
    defaultConfig {
        applicationId = "br.com.lhdf.launcher"
        minSdk = 26
        targetSdk = 35
        versionCode = vMa * 10000 + vMi * 100 + vPa
        versionName = ver
    }
    signingConfigs {
        if (ksPath != null && ksPass != null) {
            create("lhdf") {
                storeFile = file(ksPath)
                storePassword = ksPass
                keyAlias = "lhdf-launcher"
                keyPassword = ksPass
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (ksPath != null && ksPass != null) signingConfigs.getByName("lhdf") else signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}

// a tela é a mesma do PC: copia app/ e o catálogo para dentro do APK
val copiarTela by tasks.registering(Copy::class) {
    from(rootProject.file("../app")) { include("index.html", "android.js", "nacl.min.js") }
    from(rootProject.file("../catalogo.json"))
    into(layout.projectDirectory.dir("src/main/assets"))
}
tasks.named("preBuild") { dependsOn(copiarTela) }
