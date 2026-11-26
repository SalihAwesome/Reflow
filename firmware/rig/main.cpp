#include <Arduino.h>
#include <HWCDC.h>

#include <charconv>
#include <cstring>

#include "speed_presets.h"

namespace {

constexpr uint8_t motor_pwm_pin = 4;
HWCDC console;
reflow_rig::SpeedPresets presets;
bool pwm_ready = false;
int current_duty = 0;

int parseNumber(const char* token) {
    if (token == nullptr) return -1;
    const char* end = token + std::strlen(token);
    int value = 0;
    const auto result = std::from_chars(token, end, value);
    return result.ec == std::errc{} && result.ptr == end ? value : -1;
}

bool setDuty(int duty) {
    if (!ledcWrite(motor_pwm_pin, duty)) return false;
    current_duty = duty;
    return true;
}

void printCommands() {
    console.println("configure <PWM carrier Hz> | duty <0-255> | save <setpoint Hz> | run <setpoint Hz> | stop");
}

void handleCommand(char* line) {
    char* context = nullptr;
    const char* action = strtok_r(line, " \t", &context);
    if (action == nullptr) return;
    const char* argument = strtok_r(nullptr, " \t", &context);
    if (strtok_r(nullptr, " \t", &context) != nullptr) {
        printCommands();
        return;
    }

    if (std::strcmp(action, "stop") == 0 && argument == nullptr) {
        console.println(!pwm_ready || setDuty(0) ? "Stopped" : "PWM write failed");
        return;
    }

    const int value = parseNumber(argument);
    if (std::strcmp(action, "configure") == 0 && value > 0) {
        if (pwm_ready) {
            console.println("PWM already configured. Reset the rig to change the carrier.");
            return;
        }
        pwm_ready = ledcAttach(motor_pwm_pin, value, reflow_rig::pwm_resolution);
        console.println(pwm_ready ? "PWM configured, motor stopped" : "PWM configuration failed");
        return;
    }

    if (!pwm_ready) {
        console.println("Configure the PWM carrier first.");
        printCommands();
        return;
    }

    if (std::strcmp(action, "duty") == 0 && value >= 0 && value <= reflow_rig::maximum_duty) {
        console.println(setDuty(value) ? "Manual duty applied" : "PWM write failed");
    } else if (std::strcmp(action, "save") == 0) {
        console.println(presets.remember(value, current_duty)
            ? "Calibration saved until reset"
            : "Choose a 3-12 Hz setpoint with a nonzero duty");
    } else if (std::strcmp(action, "run") == 0) {
        const int duty = presets.dutyFor(value);
        if (duty == 0) {
            console.println("No calibration for that setpoint");
            return;
        }
        if (setDuty(duty)) {
            console.print("Target (Hz): ");
            console.println(value);
        } else {
            console.println("PWM write failed");
        }
    } else {
        printCommands();
    }
}

}  // namespace

void setup() {
    pinMode(motor_pwm_pin, OUTPUT);
    digitalWrite(motor_pwm_pin, LOW);
    console.begin();
    printCommands();
}

void loop() {
    static char line[64];
    static size_t length = 0;
    static bool discard_line = false;

    while (console.available() > 0) {
        const int byte = console.read();
        if (byte < 0) break;
        if (byte == '\r' || byte == '\n') {
            if (discard_line) {
                console.println("Invalid command");
            } else {
                line[length] = '\0';
                handleCommand(line);
            }
            length = 0;
            discard_line = false;
        } else if (!discard_line) {
            if (byte == '\0' || length == sizeof(line) - 1) {
                discard_line = true;
            } else {
                line[length++] = static_cast<char>(byte);
            }
        }
    }
    delay(1);
}
