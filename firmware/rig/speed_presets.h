#pragma once

#include <array>
#include <cstdint>

namespace reflow_rig {

inline constexpr int minimum_hertz = 3;
inline constexpr int maximum_hertz = 12;
inline constexpr int pwm_resolution = 8;
inline constexpr int maximum_duty = (1 << pwm_resolution) - 1;

class SpeedPresets {
public:
    bool remember(int hertz, int duty) {
        if (hertz < minimum_hertz || hertz > maximum_hertz || duty <= 0 || duty > maximum_duty) {
            return false;
        }
        duties_[hertz - minimum_hertz] = static_cast<uint8_t>(duty);
        return true;
    }

    uint8_t dutyFor(int hertz) const {
        if (hertz < minimum_hertz || hertz > maximum_hertz) return 0;
        return duties_[hertz - minimum_hertz];
    }

private:
    std::array<uint8_t, maximum_hertz - minimum_hertz + 1> duties_{};
};

}  // namespace reflow_rig
