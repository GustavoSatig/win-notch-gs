package dev.gustavosatig.notch.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// Cores do painel: fundo escuro e verde do notch; no claro o verde escurece para dar contraste
private val Dark = darkColorScheme(
    primary = Color(0xFF4ADE80),
    onPrimary = Color(0xFF00210B),
    background = Color(0xFF0B0B10),
    onBackground = Color(0xFFE7E7EC),
    surface = Color(0xFF0B0B10),
    onSurface = Color(0xFFE7E7EC),
    surfaceVariant = Color(0xFF181820),
    onSurfaceVariant = Color(0xFFB9B9C6),
    surfaceContainerHighest = Color(0xFF181820),
    surfaceContainerHigh = Color(0xFF181820),
    surfaceContainerLow = Color(0xFF14141B),
    outline = Color(0xFF6B6B7A),
    error = Color(0xFFFFB4AB),
)

private val Light = lightColorScheme(
    primary = Color(0xFF0F7A3A),
    onPrimary = Color.White,
    background = Color(0xFFF7F7FA),
    onBackground = Color(0xFF15151B),
    surface = Color(0xFFF7F7FA),
    onSurface = Color(0xFF15151B),
    surfaceVariant = Color(0xFFFFFFFF),
    onSurfaceVariant = Color(0xFF4A4A57),
    surfaceContainerHighest = Color(0xFFFFFFFF),
    surfaceContainerHigh = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFFFFFF),
    outline = Color(0xFF75757F),
    error = Color(0xFFB3261E),
)

@Composable
fun NotchTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, content = content)
}
