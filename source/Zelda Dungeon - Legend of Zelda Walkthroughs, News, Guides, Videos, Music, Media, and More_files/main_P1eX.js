$(document).ready(function ($) {
    $(document).delegate('*[data-toggle="lightbox"]', 'click', function(event) {
        event.preventDefault();
        return $(this).ekkoLightbox({
            onShown: function() {
                if (window.console) {
                    return console.log('Checking our the events huh?');
                }
            }
        });
    });
    $('#open-image').click(function (e) {
        e.preventDefault();
        $(this).ekkoLightbox();
    });
    $('#open-youtube').click(function (e) {
        e.preventDefault();
        $(this).ekkoLightbox();
    });
    $(document).click(function (e) {
        if ($(e.target).closest('.navbar-collapse').length == 0 && $('.navbar-collapse').length > 0) {
            $('.in').collapse('hide');
            event.stopPropagation();
        }
    });
    $('#sitenav').on('affix-top.bs.affix', function (e) {
        $('#sitenav .in').collapse('hide');
        event.stopPropagation();
    });
    function checkLayout() {
        function setDesktop() {
            $('#mobilenav .in').collapse('hide');
            $('#sitenav.affix-top .in').collapse('hide');
        }
        function setTablet() {
            $('#mobilenav .in').collapse('hide');
        }
        function setMobile() {
            $('#sitenav .in').collapse('hide');
            $('#sitenav .dropdown.open .dropdown-toggle').dropdown('toggle');
            $('#gamenav .dropdown.open .dropdown-toggle').dropdown('toggle');
            $('#user .dropdown.open .dropdown-toggle').dropdown('toggle');
        }
        if ($('#check-desktop').css("display") == "block") {
            setDesktop();
        }
        if ($('#check-tablet').css("display") == "block") {
            setTablet();
        }
        if ($('#check-mobile').css("display") == "block") {
            setMobile();
        }
    }
    var resizeTimer;
    $(window).resize(function() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(checkLayout, 150);
        event.stopPropagation();
    });
    $('.navbar-collapse').on('show.bs.dropdown', function (e) {
        $('.dropdown .in').collapse('hide');
        $(e.target).children('.dropdown-menu').collapse('show');
        event.stopPropagation();
    });
    $('.navbar-collapse').on('hide.bs.dropdown', function (e) {
        $(e.target).children('.dropdown-menu').collapse('hide');
        event.stopPropagation();
    });
    $("#mobilenav-toggle").click(function(e) {
        $("body").toggleClass("mobilenav-active");
    })
    $("#mobilenav .mobilenav-menu .option").click(function(e) {
        $("#mobilenav .mobilenav-menu .option").removeClass("active");
        $("#mobilenav .mobilenav-menu .menu").removeClass("active");
        $(this).addClass("active");
        var menu = $(this).data("menu");
        $("#mobilenav .mobilenav-menu .menu-"+menu).addClass("active");
    });
    $(".menu-item-has-children").each(function() {
        var menu = $(this);
        menu.addClass('dropdown');
        menu.children('a').removeAttr("href").append("<b class='caret'></b>");
        menu.children('.sub-menu').addClass('dropdown-menu');
        menu.children('a').click(function() {
            menu.toggleClass('open');
        });
    });
});