cmake_minimum_required(VERSION 3.24)
project(OTen VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)

find_package(unofficial-sodium CONFIG REQUIRED)
find_package(unofficial-sqlite3 CONFIG REQUIRED)
find_package(Qt6 REQUIRED COMPONENTS Widgets)

# Pure C++20 security core decoupled from Qt for headless testing
add_library(oten_core STATIC
    src/crypto/crypto_manager.cpp
)

target_include_directories(oten_core PUBLIC include)
target_link_libraries(oten_core PUBLIC
    unofficial-sodium::sodium
    unofficial::sqlite3::sqlite3
)

if(WIN32)
    target_link_libraries(oten_core PUBLIC crypt32 advapi32)
    target_compile_definitions(oten_core PUBLIC
        WIN32_LEAN_AND_MEAN
        NOMINMAX
        UNICODE
        _UNICODE
        _WIN32_WINNT=0x0A00
    )
endif()

if(MSVC)
    target_compile_options(oten_core PRIVATE /W4 /WX /permissive- /sdl /guard:cf /GS /ZH:SHA_256)
    target_link_options(oten_core PRIVATE /DYNAMICBASE /NXCOMPAT /HIGHENTROPYVA /GUARD:CF)
endif()

# Native Windows GUI Executable: OTen.exe (WIN32 subsystem — no attached console window)
add_executable(OTen WIN32
    src/main.cpp
    src/ui/main_window.cpp
    src/ui/resources.qrc
)

set_target_properties(OTen PROPERTIES OUTPUT_NAME "OTen")
target_link_libraries(OTen PRIVATE oten_core Qt6::Widgets)

if(WIN32)
    find_program(WINDEPLOYQT_EXECUTABLE windeployqt HINTS "${Qt6_DIR}/../../../bin")
    if(WINDEPLOYQT_EXECUTABLE)
        add_custom_command(TARGET OTen POST_BUILD
            COMMAND "${WINDEPLOYQT_EXECUTABLE}" --no-translations "$<TARGET_FILE:OTen>"
            COMMENT "Deploying Qt 6 runtime libraries beside OTen.exe"
        )
    endif()
endif()

enable_testing()
add_executable(oten_tests tests/security_tests.cpp)
target_link_libraries(oten_tests PRIVATE oten_core)
add_test(NAME oten_security_tests COMMAND oten_tests)
